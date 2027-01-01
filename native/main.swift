import AppKit
import AVFoundation
import WebKit
import UniformTypeIdentifiers

let files=FileManager.default
let testRoot=(Bundle.main.object(forInfoDictionaryKey:"PianoTestDirectory") as? String ?? ProcessInfo.processInfo.environment["PIANO_AUTONOMOUS_TEST"]).map {URL(fileURLWithPath:$0,isDirectory:true)}
let root=testRoot ?? files.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0].appendingPathComponent("Piano",isDirectory:true)
let resources=Bundle.main.resourceURL!
func json(_ o:Any)->Data { (try? JSONSerialization.data(withJSONObject:o,options:[.withoutEscapingSlashes])) ?? Data("{}".utf8) }
func local(_ path:String)->URL?{
    let file=root.appendingPathComponent(path).standardizedFileURL.resolvingSymlinksInPath()
    guard file.path.hasPrefix(root.standardizedFileURL.resolvingSymlinksInPath().path+"/") else{return nil}
    return file
}
// AVFoundation cannot reliably seek into a WebKit custom URL scheme.
// Give the web view local MP4 chunks so it can own a seekable Blob URL.
class MovieReader:NSObject,WKScriptMessageHandlerWithReply {
    func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage,replyHandler:@escaping (Any?,String?)->Void){
        guard message.frameInfo.isMainFrame,let a=message.body as? Dict,let name=a["file"] as? String,let offset=a["offset"] as? Int,offset>=0,
              let file=local(name),file.pathExtension=="mp4" else{replyHandler(nil,"Invalid recording");return}
        DispatchQueue.global(qos:.userInitiated).async {
            do{
                let input=try FileHandle(forReadingFrom:file)
                defer {try? input.close()}
                try input.seek(toOffset:UInt64(offset))
                let part=try input.read(upToCount:1024*1024)?.base64EncodedString() ?? ""
                DispatchQueue.main.async{replyHandler(part,nil)}
            }catch{DispatchQueue.main.async{replyHandler(nil,"Recording unavailable")}}
        }
    }
}
class MediaScheme:NSObject,WKURLSchemeHandler {
    func webView(_ webView:WKWebView,stop urlSchemeTask:WKURLSchemeTask){}
    func webView(_ webView:WKWebView,start task:WKURLSchemeTask){
        guard let url=task.request.url,let file=local(String(url.path.dropFirst())),
              ["jpg","png","wav","mp3","mp4","pdf"].contains(file.pathExtension),
              let data=try? Data(contentsOf:file,options:.mappedIfSafe) else{task.didFailWithError(URLError(.fileDoesNotExist));return}
        var start=0,end=data.count,status=200
        var headers=["Content-Type":UTType(filenameExtension:file.pathExtension)?.preferredMIMEType ?? "application/octet-stream","Accept-Ranges":"bytes"]
        if let range=task.request.value(forHTTPHeaderField:"Range"),range.hasPrefix("bytes="){
            let parts=range.dropFirst(6).split(separator:"-",omittingEmptySubsequences:false)
            start=max(0,min(end,Int(parts[0]) ?? 0))
            if parts.count==2,let high=Int(parts[1]),high<end {end=max(start,high+1)}
            status=206;headers["Content-Range"]="bytes \(start)-\(end-1)/\(data.count)"
        }
        headers["Content-Length"]=String(end-start)
        task.didReceive(HTTPURLResponse(url:url,statusCode:status,httpVersion:"HTTP/1.1",headerFields:headers)!)
        task.didReceive(data[start..<end]);task.didFinish()
    }
}
class Piano:NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate,WKUIDelegate {
    var window:NSWindow!,web:WKWebView!,host:Process!,input:FileHandle!,exiting=false,ready=false
    let midi=Keys(),cap=Capture(),sound=Audio()
    let writer=DispatchQueue(label:"piano.pipe",qos:.userInitiated)
    func push(_ d:Dict){
        writer.async{
            var line=json(d);line.append(10)
            try? self.input?.write(contentsOf:line)
        }
    }
    func show(_ d:Dict){
        DispatchQueue.main.async{
            if self.ready {self.web.evaluateJavaScript("window.piano("+String(decoding:json(d),as:UTF8.self)+")",completionHandler:nil)}
        }
    }
    func resetPiano(){
        let alert=NSAlert()
        alert.messageText="Reset Piano on this Mac?"
        alert.informativeText="This permanently deletes all local sessions, recordings, book photos, chats, teacher memory, saved voices and custom widgets, and restores default settings. Sign-ins and exported files stay intact."
        alert.addButton(withTitle:"Cancel")
        alert.addButton(withTitle:"Reset Piano").hasDestructiveAction=true
        guard alert.runModal() == .alertSecondButtonReturn else{return}
        ready=false
        sound.stop(true)
        cap.configure([:],root:root)
        // Stop writers before removing their files. A fresh web view load
        // also clears the current book, lesson, drafts and playback state.
        host.terminationHandler=nil
        push(["type":"shutdown"])
        writer.sync{try? input.close()}
        host.waitUntilExit()
        do {
            for name in ["sessions","voice","changes","profile","work","piano.sqlite","piano.sqlite-wal","piano.sqlite-shm","diagnostics.log"] {
                let url=root.appendingPathComponent(name)
                if files.fileExists(atPath:url.path){try files.removeItem(at:url)}
            }
        } catch {NSAlert(error:error).runModal()}
        start()
        web.reload()
    }
    func start(resume:Bool=false){
        let task=Process(),send=Pipe(),recv=Pipe()
        task.executableURL=URL(fileURLWithPath:"/opt/homebrew/bin/node")
        task.currentDirectoryURL=resources
        task.arguments=["--disable-warning=ExperimentalWarning",resources.appendingPathComponent("host/main.mjs").path,root.path]
        if resume {task.arguments?.append("--resume")}
        var environment=ProcessInfo.processInfo.environment.filter{["HOME","USER","TMPDIR","LANG"].contains($0.key)}
        environment["PATH"]="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
        if NSEvent.modifierFlags.contains(.option){environment["NO_WIDGETS"]="1"}
        task.environment=environment
        task.standardInput=send;task.standardOutput=recv
        let log=root.appendingPathComponent("diagnostics.log")
        if !files.fileExists(atPath:log.path){files.createFile(atPath:log.path,contents:nil)}
        task.standardError=try? FileHandle(forWritingTo:log)
        host=task;input=send.fileHandleForWriting
        task.terminationHandler={_ in DispatchQueue.main.async{
            if !self.exiting{
                self.sound.stop(true);self.cap.configure([:],root:root)
                self.show(["type":"notice","text":"Lesson service stopped. Reopen Piano to recover."])
            }
        }}
        do{try task.run()}catch{NSAlert(error:error).runModal();return}
        DispatchQueue.global(qos:.userInitiated).async{
            var data=Data()
            while true{
                let chunk=recv.fileHandleForReading.availableData
                if chunk.isEmpty {break}
                data.append(chunk)
                while let i=data.firstIndex(of:10){
                    let line=data[..<i];data.removeSubrange(...i)
                    if let obj=try? JSONSerialization.jsonObject(with:line) as? Dict {
                        DispatchQueue.main.async{if task === self.host {self.route(obj)}}
                    }
                }
            }
        }
    }
    // Test windows replay timestamped packets from an isolated recording.
    // They never connect to the student's devices.
    var testEnd:Int64?
    func toggleCapture(_ message:Dict){
        func toggle(_ time:Int64){
            var command:Dict=["type":"finish","us":time]
            command["practiceId"]=message["practiceId"] as? String
            push(command)
        }
        guard let folder=testRoot,let packets=try? Data(contentsOf:folder.appendingPathComponent("packets.ndjson")) else{
            toggle(us());return
        }
        if let end=testEnd {
            toggle(end);testEnd=nil
            return
        }
        let start=us()
        toggle(start)
        for line in packets.split(separator:10){
            guard var packet=(try? JSONSerialization.jsonObject(with:line)) as? Dict,let stamp=packet["us"] as? Int64 else {continue}
            packet["us"]=start+stamp
            if packet["type"] as? String=="finish" {testEnd=start+stamp;break}
            push(packet)
        }
    }
    func route(_ a:Dict){
        switch a["type"] as? String {
        case "refreshPiano":
            // The teacher has published a signed build of this copy. Keep
            // the same window, keyboard and devices throughout the refresh.
            ready=false
            if a["host"] as? Bool == true {
                host.terminationHandler=nil
                push(["type":"shutdown"])
                writer.sync{try? input.close()}
                host.waitUntilExit()
                start(resume:a["resume"] as? Bool == true)
            }
            web.reloadFromOrigin()
        case "configure":
            if testRoot != nil {return}
            midi.configurePiano(a)
            cap.configure(a,root:root)
            if let preferred=a["midiID"] as? String,preferred != midi.preferred {midi.preferred=preferred;midi.refresh()}
        case "sound":sound.play(a)
        case "stopClick":sound.click?.stop();sound.click=nil
        case "seekSpeech":sound.seekSpeech(a)
        case "stop":sound.stop(a["all"] as? Bool == true);show(a)
        case "toggleAudio":
            sound.paused.toggle()
            if sound.paused {sound.player?.pause()}else{sound.player?.play()}
        case "midiOut":
            if let id=a["id"] as? String,let data=a["bytes"] as? [Int]{midi.send(data.map{UInt8(clamping:$0)},to:id)}
        case "auth","source":if let raw=a["url"] as? String,let url=URL(string:raw),url.scheme=="https"{NSWorkspace.shared.open(url)}
        case "reveal":if let path=a["path"] as? String,let file=local(path){NSWorkspace.shared.activateFileViewerSelecting([file])}
        case "export":
            guard let path=a["path"] as? String,let file=local(path) else{return}
            let panel=NSSavePanel();panel.nameFieldStringValue=file.lastPathComponent
            panel.beginSheetModal(for:window){result in if result == .OK,let url=panel.url{
                do{try files.copyItem(at:file,to:url)}catch{NSAlert(error:error).runModal()}
            }}
        default:show(a)
        }
    }
    func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage){
        guard message.frameInfo.isMainFrame,let a=message.body as? Dict,let type=a["type"] as? String else{return}
        switch type{
        case "testVideo":
            if let folder=testRoot {try? json(a).write(to:folder.appendingPathComponent("video-"+String(us())+".json"))}
        case "ready":
            ready=true;push(["type":"ready","us":us()])
            if testRoot == nil {midi.refresh();cap.devices();sound.devices()}
        case "finish":toggleCapture(a)
        case "reset":resetPiano()
        case "snap":
            if let folder=testRoot{
                if let data=try? Data(contentsOf:folder.appendingPathComponent("page.jpg")){
                    show(["type":"photo","data":data.base64EncodedString()])
                }
            }else{cap.q.async{self.cap.snap=true}}
        case "key":if enterKey(){show(["type":"notice","text":"API key saved in Keychain."])}
        case "import":
            let panel=NSOpenPanel();panel.allowedContentTypes=[.image];panel.allowsMultipleSelection=true
            panel.beginSheetModal(for:window){r in if r == .OK {for url in panel.urls {if let img=NSImage(contentsOf:url){self.photo(img)}}}}
        case "paste":
            if let img=NSImage(pasteboard:.general){photo(img)}
        case "ptt":
            sound.stop(false)
            push(a)
        case "stop","back":sound.stop(true);push(a)
        case "openSettings":NSWorkspace.shared.open(URL(string:"x-apple.systempreferences:com.apple.preference.security?Privacy_Camera")!)
        default:push(a)
        }
    }
    func photo(_ img:NSImage){
        guard let t=img.tiffRepresentation,let rep=NSBitmapImageRep(data:t),let data=rep.representation(using:.jpeg,properties:[.compressionFactor:0.98]) else{return}
        show(["type":"photo","data":data.base64EncodedString()])
    }
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void){
        let url=action.request.url
        decisionHandler((url?.isFileURL==true && url?.lastPathComponent=="index.html") || url?.scheme=="about" ? .allow:.cancel)
    }
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView){ready=false;webView.reload()}
    func webView(_ webView:WKWebView,runJavaScriptConfirmPanelWithMessage message:String,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping(Bool)->Void){
        guard frame.isMainFrame else{completionHandler(false);return}
        let a=NSAlert();a.messageText=message;a.addButton(withTitle:"Continue");a.addButton(withTitle:"Cancel");completionHandler(a.runModal() == .alertFirstButtonReturn)
    }
    func applicationDidFinishLaunching(_ notification:Notification){
        try? files.createDirectory(at:root,withIntermediateDirectories:true)
        signal(SIGPIPE,SIG_IGN)
        let menu=NSMenu()
        let appMenu=NSMenu();appMenu.addItem(withTitle:"Quit Piano",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        menu.addItem(withTitle:"Piano",action:nil,keyEquivalent:"").submenu=appMenu
        let edit=NSMenu(title:"Edit")
        for (name,k) in [("Undo","z"),("Cut","x"),("Copy","c"),("Paste","v"),("Select All","a")]{
            edit.addItem(withTitle:name,action:Selector(name=="Select All" ? "selectAll:":name.lowercased()+":"),keyEquivalent:k)
        }
        menu.addItem(withTitle:"Edit",action:nil,keyEquivalent:"").submenu=edit;NSApp.mainMenu=menu
        window=NSWindow(contentRect:NSRect(x:0,y:0,width:1130,height:735),styleMask:[.titled,.closable,.miniaturizable,.resizable,.fullSizeContentView],backing:.buffered,defer:false)
        window.title="Piano";window.titleVisibility = .hidden;window.titlebarAppearsTransparent=true;window.isMovableByWindowBackground=true
        window.minSize=NSSize(width:850,height:570);window.center();window.setFrameAutosaveName("Piano")
        window.isReleasedWhenClosed=false
        let config=WKWebViewConfiguration()
        if testRoot != nil {
            config.userContentController.addUserScript(WKUserScript(source:"document.querySelectorAll('video').forEach(v=>{v.muted=true; for(const event of ['playing','ended','error','seeked'])v.addEventListener(event,()=>window.webkit.messageHandlers.host.postMessage({type:'testVideo',event,id:v.id,time:v.currentTime,width:v.videoWidth,error:v.error?.message||''}))})",injectionTime:.atDocumentEnd,forMainFrameOnly:true))
        }
        config.websiteDataStore = .nonPersistent()
        config.mediaTypesRequiringUserActionForPlayback=[]
        config.userContentController.add(self,name:"host")
        config.userContentController.addScriptMessageHandler(MovieReader(),contentWorld:.page,name:"movie")
        config.userContentController.addScriptMessageHandler(PianoSample(folder:resources.appendingPathComponent("samples")),contentWorld:.page,name:"pianoSample")
        config.setURLSchemeHandler(MediaScheme(),forURLScheme:"lesson")
        web=WKWebView(frame:window.contentView!.bounds,configuration:config)
        web.navigationDelegate=self;web.uiDelegate=self;window.contentView=web
        if testRoot != nil { window.title="Piano Test" }
        cap.received=push;cap.ui=show;sound.base=root;sound.emit=push;sound.display=show
        midi.received=push
        midi.pianoUnavailable={ [weak self] in
            guard let window=self?.window else {return}
            let alert=NSAlert()
            alert.alertStyle = .critical
            alert.messageText="Piano sound is muted"
            alert.informativeText="Salamander couldn’t start. Turn Piano sound off and back on to try again."
            alert.beginSheetModal(for:window)
        }
        start();if testRoot == nil {midi.start()}
        let page=resources.appendingPathComponent("ui/index.html")
        web.loadFileURL(page,allowingReadAccessTo:page.deletingLastPathComponent())
        window.makeKeyAndOrderFront(nil);NSApp.activate(ignoringOtherApps:true)
        var addr=AudioObjectPropertyAddress(mSelector:kAudioHardwarePropertyDevices,mScope:kAudioObjectPropertyScopeGlobal,mElement:0)
        AudioObjectAddPropertyListenerBlock(1,&addr,.main){_,_ in self.sound.devices()}
        addr.mSelector=kAudioHardwarePropertyDefaultOutputDevice
        AudioObjectAddPropertyListenerBlock(1,&addr,.main){_,_ in self.midi.defaultOutputChanged()}
        for name in [AVCaptureDevice.wasConnectedNotification,AVCaptureDevice.wasDisconnectedNotification]{
            NotificationCenter.default.addObserver(forName:name,object:nil,queue:.main){_ in self.cap.devices();self.push(["type":"reconnect"])}
        }
        for name in [NSWorkspace.willSleepNotification,NSWorkspace.didWakeNotification]{
            NSWorkspace.shared.notificationCenter.addObserver(forName:name,object:nil,queue:.main){_ in self.push(["type":"gap","us":us(),"text":"Sleep or wake interrupted capture"])}
        }
        NSEvent.addLocalMonitorForEvents(matching:.keyDown){e in
            if e.keyCode==53 {self.sound.stop(true);self.push(["type":"stop"])}
            return e
        }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool{true}
    func applicationWillTerminate(_ notification:Notification){exiting=true;sound.stop(true);push(["type":"shutdown"]);writer.sync{try? self.input?.close()}}
}
let app=NSApplication.shared,delegate=Piano()
app.delegate=delegate
app.setActivationPolicy(.regular)
app.run()
