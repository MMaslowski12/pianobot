import AppKit
import AVFoundation
import CoreAudio
import CryptoKit

func outputs()->[Dict] {
    var size:UInt32=0
    var address=AudioObjectPropertyAddress(mSelector:kAudioHardwarePropertyDevices,mScope:kAudioObjectPropertyScopeGlobal,mElement:0)
    AudioObjectGetPropertyDataSize(1,&address,0,nil,&size)
    var devices=[AudioDeviceID](repeating:0,count:Int(size)/4)
    guard size>0,AudioObjectGetPropertyData(1,&address,0,nil,&size,&devices)==0 else{return []}
    return devices.compactMap{device in
        func value(_ key:AudioObjectPropertySelector)->String{
            var addr=AudioObjectPropertyAddress(mSelector:key,mScope:kAudioObjectPropertyScopeGlobal,mElement:0)
            var v:Unmanaged<CFString>?,n=UInt32(MemoryLayout<CFString>.size)
            guard AudioObjectGetPropertyData(device,&addr,0,nil,&n,&v)==0 else{return ""}
            return (v?.takeRetainedValue() as String?) ?? ""
        }
        var addr=AudioObjectPropertyAddress(mSelector:kAudioDevicePropertyStreams,mScope:kAudioObjectPropertyScopeOutput,mElement:0)
        guard AudioObjectGetPropertyDataSize(device,&addr,0,nil,&size)==0,size>0 else{return nil}
        return ["id":value(kAudioDevicePropertyDeviceUID),"name":value(kAudioObjectPropertyName)]
    }
}
let keychain:Dict=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:"local.piano.voice",kSecAttrAccount as String:"ElevenLabs"]
func enterKey()->Bool{
    let alert=NSAlert(),field=NSSecureTextField(frame:NSRect(x:0,y:0,width:340,height:26))
    alert.messageText="ElevenLabs API key"
    alert.informativeText="Only spoken lines and voice settings go to ElevenLabs. New lines may consume API credits. Identical replays use the local cache."
    alert.accessoryView=field;alert.addButton(withTitle:"Save in Keychain");alert.addButton(withTitle:"Cancel")
    alert.window.initialFirstResponder=field
    guard alert.runModal() == .alertFirstButtonReturn,!field.stringValue.isEmpty else{return false}
    let secret=[kSecValueData as String:Data(field.stringValue.utf8)]
    let status=SecItemUpdate(keychain as CFDictionary,secret as CFDictionary)
    return status==0 || (status==errSecItemNotFound && SecItemAdd(keychain.merging(secret){_,b in b} as CFDictionary,nil)==0)
}
func elevenKey()->String?{
    var value:CFTypeRef?
    var query=keychain;query[kSecReturnData as String]=true
    guard SecItemCopyMatching(query as CFDictionary,&value)==0,let data=value as? Data else{return nil}
    return String(data:data,encoding:.utf8)
}
private struct TimedSpeech:Decodable {
    let audio_base64:Data
    let alignment:Alignment?
    struct Alignment:Decodable {
        let characters:[String]
        let character_start_times_seconds:[Double]
        var times:[Double] {
            zip(characters,character_start_times_seconds).flatMap { character,start in
                repeatElement(start,count:character.utf16.count)
            }
        }
    }
}
class Audio:NSObject {
    var emit:(Dict)->Void={_ in}
    var display:(Dict)->Void={_ in}
    var times=[Double]()
    var player:AVAudioPlayer?, click:AVAudioPlayer?, delay:Timer?,monitor:Timer?
    var request:URLSessionDataTask?
    var wordOffset:Int?
    var token="",paused=false,until=0.0,uid="",clickID=""
    var base=URL(fileURLWithPath:"/")
    func devices(){
        let options=outputs()
        if (!uid.isEmpty && player != nil && !options.contains{$0["id"] as? String==uid}) || (!clickID.isEmpty && click != nil && !options.contains{$0["id"] as? String==clickID}) {
            stop(true);emit(["type":"notice","text":"Output disconnected. Choose an audio device in Settings."])
        }
        emit(["type":"outputs","outputs":options])
    }
    func stop(_ all:Bool){
        token="";monitor?.invalidate();delay?.invalidate()
        request?.cancel();request=nil
        player?.stop();player=nil;paused=false
        if all {click?.stop();click=nil}
    }
    func finish(_ id:String){
        if token != id{return}
        stop(false);emit(["type":"played","token":id])
    }
    func wordTime()->Double?{
        guard let offset=wordOffset,times.indices.contains(offset) else{return nil}
        return times[offset]
    }
    func seekSpeech(_ a:Dict){
        guard a["token"] as? String == token else{return}
        wordOffset=a["wordOffset"] as? Int
        // If the API request is still running, start() will use the new offset.
        guard let player else{return}
        player.currentTime=wordTime() ?? 0
        if paused {paused=false;player.play()}
    }
    // Both review tracks are rendered by Piano as 48 kHz mono 16-bit WAV.
    // Give the player just the selected frames so it wraps on the audio clock.
    private func reviewPlayer(_ url:URL, start:Double, length:Double) throws -> AVAudioPlayer {
        let source=try Data(contentsOf:url,options:.mappedIfSafe)
        let first=44+2*Int((start*48).rounded()), count=2*Int((length*48).rounded())
        var wav=Data(source.prefix(44))
        wav.append(source.dropFirst(first).prefix(count))
        wav.count=44+count // keep trailing rests in the score
        for (i,size) in [(4,count+36),(40,count)] {
            var value=UInt32(size).littleEndian
            withUnsafeBytes(of:&value){wav.replaceSubrange(i..<i+4,with:$0)}
        }
        let player=try AVAudioPlayer(data:wav)
        player.numberOfLoops = -1
        return player
    }
    func play(_ a:Dict){
        let loop=a["loop"] as? Bool==true
        let id=a["token"] as? String ?? ""
        if !loop {stop(false);token=id;wordOffset=a["wordOffset"] as? Int}
        else {click?.stop();click=nil}
        let rate=a["speed"] as? Double ?? 1, device=a["device"] as? String ?? ""
        let volume=Float(a["volume"] as? Double ?? 0.9)
        func start(_ url:URL){
            if !loop && id != self.token{return}
            do{
                let region=a["reviewLoop"] as? [String:Double]
                let p:AVAudioPlayer
                if let region,let start=region["start"],let length=region["length"] {
                    p=try self.reviewPlayer(url,start:start,length:length)
                }else{p=try AVAudioPlayer(contentsOf:url)}
                if !device.isEmpty {
                    guard outputs().contains(where:{$0["id"] as? String==device}) else{ throw NSError(domain:"Output",code:1)}
                    p.currentDevice=device
                }
                p.volume=testRoot == nil ? volume : 0;p.enableRate=true;p.rate=Float(rate)
                if loop {p.numberOfLoops = -1; self.click=p;self.clickID=device}
                else{
                    self.times=[]
                    if url.pathExtension=="mp3",let data=try? Data(contentsOf:url.appendingPathExtension("times.json")){
                        self.times=(try? JSONDecoder().decode([Double].self,from:data)) ?? []
                    }
                    p.currentTime=self.wordTime() ?? ((a["from"] as? Double ?? 0)/1000)
                    self.player=p;self.uid=device
                    self.until=region == nil ? min(p.duration,(a["to"] as? Double ?? 1e10)/1000) : Double.greatestFiniteMagnitude
                }
                guard p.play() else{throw NSError(domain:"Playback",code:1)}
                if let folder=testRoot {
                    let entry:Dict=["path":url.path,"start":p.currentTime,"end":self.until,"level":volume,"muted":p.volume==0,"playing":p.isPlaying,"token":id]
                    try? json(entry).write(to:folder.appendingPathComponent("playback-"+String(us())+".json"))
                }
                if !loop{
                    self.emit(["type":"audible","token":id,"seekable":!self.times.isEmpty])
                    self.display(["type":"playhead","token":id,"ms":p.currentTime*1000,"times":self.times])
                    var last=p.currentTime
                    self.monitor=Timer.scheduledTimer(withTimeInterval:0.015,repeats:true){_ in
                        guard !self.paused else{return}
                        let now=p.currentTime
                        if !p.isPlaying || now>=self.until {self.finish(id);return}
                        if abs(now-last)>=0.025 {
                            self.display(["type":"playhead","token":id,"ms":now*1000])
                            last=now
                        }
                    }
                }
            }catch{self.emit(["type":"notice","text":"Playback unavailable. Check the selected output."]);if !loop{self.finish(id)}}
        }
        if let file=a["file"] as? String {start(base.appendingPathComponent(file));return}
        guard let text=a["text"] as? String else{finish(id);return}
        let pace=Int(a["pace"] as? Double ?? 170)
        guard let remote=a["remote"] as? String,let model=a["model"] as? String else {finish(id);return}
        let key=[remote,model,text,String(pace)].joined(separator:"|")
        let hash=SHA256.hash(data:Data(key.utf8)).map{String(format:"%02x",$0)}.joined()
        let mp3=base.appendingPathComponent("voice/"+hash+".mp3")
        if FileManager.default.fileExists(atPath:mp3.path){start(mp3);return}
        if a["cachedOnly"] as? Bool==true {emit(["type":"notice","text":"No ElevenLabs recording is cached for this reply."]);finish(id);return}
        guard let secret=elevenKey(),let url=URL(string:"https://api.elevenlabs.io/v1/text-to-speech/")?.appendingPathComponent(remote) else{
            emit(["type":"notice","text":"Set your ElevenLabs API key or choose ElevenLabs via Codex."]);finish(id);return
        }
        var req=URLRequest(url:url.appendingPathComponent("with-timestamps"));req.httpMethod="POST";req.timeoutInterval=65
        req.setValue(secret,forHTTPHeaderField:"xi-api-key");req.setValue("application/json",forHTTPHeaderField:"Content-Type")
        req.httpBody=try? JSONSerialization.data(withJSONObject:["text":text,"model_id":model,"voice_settings":["speed":max(0.7,min(1.2,Double(pace)/170))]])
        emit(["type":"submitted","count":text.count,"model":model])
        request=URLSession.shared.dataTask(with:req){data,res,error in DispatchQueue.main.async{
            guard self.token==id else{return}
            if let data,(res as? HTTPURLResponse)?.statusCode==200,
               let speech=try? JSONDecoder().decode(TimedSpeech.self,from:data),
               (try? speech.audio_base64.write(to:mp3,options:.atomic)) != nil {
                if let times=speech.alignment?.times {
                    try? JSONEncoder().encode(times).write(to:mp3.appendingPathExtension("times.json"),options:.atomic)
                }
                start(mp3)
            }
            else {self.emit(["type":"notice","text":"ElevenLabs could not generate this line."]);self.finish(id)}
        }}
        request?.resume()
    }
}
