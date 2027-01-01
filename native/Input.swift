import Foundation
import AVFoundation
import CoreMIDI
import CoreImage

typealias Dict = [String:Any]
func us(_ tick:UInt64 = mach_absolute_time()) -> Int64 {
    var tb=mach_timebase_info_data_t()
    mach_timebase_info(&tb)
    return Int64(Double(tick)*Double(tb.numer)/Double(tb.denom)/1000)
}
func midiName(_ point:MIDIEndpointRef)->String {
    var string:Unmanaged<CFString>?
    MIDIObjectGetStringProperty(point,kMIDIPropertyDisplayName,&string)
    return (string?.takeRetainedValue() as String?) ?? "MIDI"
}
func midiID(_ point:MIDIEndpointRef)->String {
    var id:Int32=0
    MIDIObjectGetIntegerProperty(point,kMIDIPropertyUniqueID,&id)
    return String(id)
}
class Keys {
    var client=MIDIClientRef(), port=MIDIPortRef(),out=MIDIPortRef()
    var source=MIDIEndpointRef(), preferred="",outID=""
    var endpoints:[String:MIDIEndpointRef]=[:]
    var received: (Dict)->Void = {_ in }
    var pianoUnavailable: ()->Void = {}
    var status:UInt8=0, data=[UInt8]()
    private var live:LivePiano?
    private var grand:LivePiano?
    private var loadingGrand=false
    private var pianoSettings:Dict=[:]
    func defaultOutputChanged() {
        if pianoSettings["output"] as? String == "" {
            configurePiano(pianoSettings, reroute:true)
        }
    }
    func configurePiano(_ a:Dict, reroute:Bool=false) {
        pianoSettings = a
        let enabled = a["pianoSounds"] as? Bool == true
        let output = a["output"] as? String ?? ""
        let level = Float(a["level"] as? Double ?? 0.86)
        // Stopping an engine also unloads the sampler's files. Never carry
        // that sampler over to the engine for a different output.
        if let previous=grand, reroute || previous.output != output {
            grand=nil
            q.async {
                self.live=nil
                previous.stop()
            }
        }
        // Loading 480 attacks must never block the MIDI queue.
        if enabled && grand == nil {
            guard !loadingGrand else {return}
            loadingGrand=true
            let folder=Bundle.main.resourceURL!.appendingPathComponent("samples")
            DispatchQueue.global(qos:.userInitiated).async {
                let voice=try? LivePiano(output:output,piano:LivePiano.salamander(in:folder))
                DispatchQueue.main.async {
                    self.loadingGrand=false
                    if output != (self.pianoSettings["output"] as? String ?? "") {
                        self.configurePiano(self.pianoSettings)
                        return
                    }
                    guard let voice else {
                        if self.pianoSettings["pianoSounds"] as? Bool == true {self.pianoUnavailable()}
                        return
                    }
                    self.grand=voice
                    self.configurePiano(self.pianoSettings)
                }
            }
            return
        }
        q.async { [grand] in
            guard enabled,let voice=grand else {
                self.live?.pause()
                self.live=nil
                return
            }
            do {
                try voice.start(level:level)
                self.live = voice
            } catch {
                self.live=nil
                DispatchQueue.main.async {
                    guard self.grand === voice else {return}
                    self.grand=nil
                    if self.pianoSettings["pianoSounds"] as? Bool == true {self.pianoUnavailable()}
                }
            }
        }
    }
    let q=DispatchQueue(label:"piano.midi",qos:.userInteractive)
    func start() {
        connectPorts()
        refresh()
        // A failed port or source connection may never get another setup event.
        Timer.scheduledTimer(withTimeInterval:2,repeats:true){ [weak self] timer in
            guard let self else {timer.invalidate();return}
            if self.source == 0 {
                if self.port == 0 {self.connectPorts()}
                if MIDIGetNumberOfSources() > 0 {self.refresh()}
            }
        }
    }
    private func connectPorts() {
        if client != 0 {MIDIClientDispose(client)}
        client=0;port=0;out=0
        let started=MIDIClientCreateWithBlock("Piano" as CFString,&client){ [weak self] notice in
            switch notice.pointee.messageID {
            case .msgSetupChanged,.msgObjectAdded,.msgObjectRemoved,.msgPropertyChanged:
                DispatchQueue.main.async {self?.refresh()}
            default:break
            }
        }
        guard started == noErr else {client=0;return}
        let opened=MIDIInputPortCreateWithBlock(client,"Lesson" as CFString,&port){[weak self] packets,_ in
            let count=packets.pointee.numPackets
            withUnsafePointer(to:packets.pointee.packet){ first in
                var p=first
                for _ in 0..<count {
                    let stamp=p.pointee.timeStamp, len=Int(p.pointee.length),now=us(stamp == 0 ? mach_absolute_time():stamp)
                    let raw=UnsafeRawPointer(p).advanced(by:MemoryLayout<MIDIPacket>.offset(of:\.data)!)
                    let bytes=Array(UnsafeBufferPointer(start:raw.assumingMemoryBound(to:UInt8.self),count:len))
                    self?.q.async {self?.parse(bytes,now,stamp)}
                    p=UnsafePointer(MIDIPacketNext(p))
                }
            }
        }
        guard opened == noErr else {port=0;return}
        MIDIOutputPortCreate(client,"Examples" as CFString,&out)
    }
    func parse(_ bytes:[UInt8],_ now:Int64,_ stamp:UInt64){
        for b in bytes {
            if b>=248 {continue}
            if b>=128 {status=b;data=[];continue}
            if status<128 || status>=240 {continue}
            data.append(b)
            if data.count == ((status>>4==12 || status>>4==13) ? 1:2) {
                live?.receive(status,data)
                received(["type":"midi","us":now,"ticks":String(stamp),"receipt":stamp==0,"bytes":[status]+data,"source":midiID(source)])
                data=[]
            }
        }
    }
    func refresh(){
        let sources=(0..<MIDIGetNumberOfSources()).map{MIDIGetSource($0)}.filter{ endpoint in
            guard endpoint != 0 else {return false}
            var offline:Int32=0
            MIDIObjectGetIntegerProperty(endpoint,kMIDIPropertyOffline,&offline)
            return offline == 0
        }
        let next=sources.first{midiID($0)==preferred} ?? (preferred.isEmpty ? sources.first ?? 0:0)
        if next != source {
            if source != 0 {MIDIPortDisconnectSource(port,source); received(["type":"gap","text":"Piano disconnected"])}
            q.async {self.live?.silence()}
            source=next
            if source != 0 && (port == 0 || MIDIPortConnectSource(port,source,nil) != noErr) {
                source=0
                if port != 0 {MIDIPortDispose(port);port=0}
            }
        }
        endpoints=[:]
        let destinations=(0..<MIDIGetNumberOfDestinations()).map{MIDIGetDestination($0)}.filter{$0 != 0}
        for d in destinations {endpoints[midiID(d)]=d}
        received(["type":"devices","input":source==0 ? "":midiID(source),"inputs":sources.map{["id":midiID($0),"name":midiName($0)]},"destinations":destinations.map{["id":midiID($0),"name":midiName($0)]}])
    }
    func send(_ bytes:[UInt8],to:String) {
        guard let endpoint=endpoints[to],bytes.count==3 else{return}
        var packets=MIDIPacketList()
        withUnsafeMutablePointer(to:&packets){ptr in
            let packet=MIDIPacketListInit(ptr)
            _ = MIDIPacketListAdd(ptr,MemoryLayout<MIDIPacketList>.size,packet,0,3,bytes)
            MIDISend(out,endpoint,ptr)
        }
    }
}

// Encode camera frames on the take's host clock while the student is playing.
// The timestamped JPEGs remain the source for individual frames and recovery.
final class TakeMovie {
    let start:Int64, url:URL
    private var writer:AVAssetWriter?
    private var pixels:AVAssetWriterInputPixelBufferAdaptor?
    init(folder:URL,start:Int64){
        self.start=start
        url=folder.appendingPathComponent("\(start).mov")
    }
    func append(_ pixel:CVPixelBuffer,at now:Int64){
        if writer == nil {
            guard let writer=try? AVAssetWriter(outputURL:url,fileType:.mov) else{return}
            self.writer=writer
            let input=AVAssetWriterInput(mediaType:.video,outputSettings:[
                AVVideoCodecKey:AVVideoCodecType.h264,
                AVVideoWidthKey:CVPixelBufferGetWidth(pixel),AVVideoHeightKey:CVPixelBufferGetHeight(pixel),
                AVVideoCompressionPropertiesKey:[AVVideoAllowFrameReorderingKey:false]
            ])
            input.expectsMediaDataInRealTime=true
            let adaptor=AVAssetWriterInputPixelBufferAdaptor(assetWriterInput:input,sourcePixelBufferAttributes:nil)
            writer.add(input)
            guard writer.startWriting() else{return}
            writer.startSession(atSourceTime:.zero)
            pixels=adaptor
        }
        guard let pixels,pixels.assetWriterInput.isReadyForMoreMediaData else{return}
        pixels.append(pixel,withPresentationTime:CMTime(value:max(0,now-start),timescale:1_000_000))
    }
    func finish(_ send:@escaping (Dict)->Void){
        let done={ [self] in
            let ok=writer?.status == .completed
            if !ok {try? FileManager.default.removeItem(at:url)}
            send(["type":"movieReady","start":start,"ok":ok])
        }
        guard let writer,writer.status == .writing else{done();return}
        pixels?.assetWriterInput.markAsFinished()
        writer.finishWriting(completionHandler:done)
    }
}

class Capture:NSObject, AVCaptureVideoDataOutputSampleBufferDelegate, AVCaptureAudioDataOutputSampleBufferDelegate {
    let q=DispatchQueue(label:"piano.camera",qos:.userInitiated)
    let context=CIContext(options:[.cacheIntermediates:false])
    let session=AVCaptureSession()
    var received:(Dict)->Void={_ in}, ui:(Dict)->Void={_ in}
    var folder:URL?, stamp:Int64=0, meterStamp:Int64=0, snap=false, current="", generation=0
    var recordMic=false, recordCamera=false
    private var movie:TakeMovie?
    var question:Data?
    var requestedCamera="",requestedMic=""
    func devices(){
        func list(_ media:AVMediaType)->[Dict]{AVCaptureDevice.devices(for:media).map{["id":$0.uniqueID,"name":$0.localizedName]}}
        received(["type":"av","cameras":list(.video),"microphones":list(.audio)])
    }
    func configure(_ options:Dict,root:URL){
        q.async{
            self.folder=(options["record"] as? String).map{root.appendingPathComponent($0)}
            self.recordMic=options["mic"] as? Bool == true
            self.recordCamera=options["recordCamera"] as? Bool == true
            let start=options["takeStart"] as? Int64
            if self.movie?.start != start {
                self.movie?.finish(self.received)
                self.movie=nil
                if self.recordCamera,let start,let folder=self.folder {
                    self.movie=TakeMovie(folder:folder,start:start)
                    self.received(["type":"movieStart","start":start])
                }
            }
            self.requestedCamera=options["cameraID"] as? String ?? ""
            self.requestedMic=options["micID"] as? String ?? ""
            let pressed=options["ptt"] as? Bool == true
            if pressed && self.question == nil {self.question=Data()}
            if !pressed, let data=self.question {
                self.question=nil
                self.received(["type":"questionAudio","pcm":data.base64EncodedString()])
            }
            self.run(options["camera"] as? Bool == true,self.recordMic || options["monitorMic"] as? Bool == true || pressed)
        }
    }
    func run(_ video:Bool,_ audio:Bool){
        generation+=1
        let gen=generation
        for (want,type) in [(video,AVMediaType.video),(audio,AVMediaType.audio)] where want && AVCaptureDevice.authorizationStatus(for:type) == .notDetermined {
            AVCaptureDevice.requestAccess(for:type){_ in self.q.async{if self.generation==gen{self.run(video,audio)}}}
            return
        }
        let key="\(video)\(audio)"+requestedCamera+requestedMic
        if key==current && session.isRunning {return}
        if session.isRunning {session.stopRunning()}
        current=key
        session.beginConfiguration()
        session.inputs.forEach{session.removeInput($0)}
        session.outputs.forEach{session.removeOutput($0)}
        var gotVideo=false, gotAudio=false
        for (want,type,id) in [(video,AVMediaType.video,requestedCamera),(audio,AVMediaType.audio,requestedMic)] where want {
            let device=id.isEmpty ? AVCaptureDevice.default(for:type):AVCaptureDevice(uniqueID:id)
            guard AVCaptureDevice.authorizationStatus(for:type) == .authorized, let device, let input=try? AVCaptureDeviceInput(device:device), session.canAddInput(input) else {
                received(["type":"notice","text":(type == .video ? "Camera":"Microphone")+" unavailable. Check System Settings → Privacy & Security."]);continue
            }
            session.addInput(input)
            if type == .video {
                if session.canSetSessionPreset(.hd1920x1080){session.sessionPreset = .hd1920x1080}
                let output=AVCaptureVideoDataOutput()
                output.alwaysDiscardsLateVideoFrames=true
                output.videoSettings=[kCVPixelBufferPixelFormatTypeKey as String:kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange]
                output.setSampleBufferDelegate(self,queue:q)
                if session.canAddOutput(output){
                    session.addOutput(output);gotVideo=true
                    if let c=output.connection(with:.video),c.isVideoMirroringSupported {c.automaticallyAdjustsVideoMirroring=false;c.isVideoMirrored=false}
                }
            }else{
                let output=AVCaptureAudioDataOutput()
                output.audioSettings=[AVFormatIDKey:kAudioFormatLinearPCM,AVSampleRateKey:48000,AVNumberOfChannelsKey:1,AVLinearPCMBitDepthKey:16,AVLinearPCMIsFloatKey:false,AVLinearPCMIsBigEndianKey:false]
                output.setSampleBufferDelegate(self,queue:q)
                if session.canAddOutput(output){session.addOutput(output);gotAudio=true}
            }
        }
        session.commitConfiguration()
        if gotVideo || gotAudio {session.startRunning()}
        received(["type":"recording","video":gotVideo,"audio":gotAudio])
    }
    func captureOutput(_ output:AVCaptureOutput,didDrop sampleBuffer:CMSampleBuffer,from connection:AVCaptureConnection){
        received(["type":"drop","us":us()])
    }
    func captureOutput(_ output:AVCaptureOutput,didOutput sampleBuffer:CMSampleBuffer,from connection:AVCaptureConnection){
        let pts=CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
        let hostTime=session.synchronizationClock.map{CMSyncConvertTime(pts,from:$0,to:CMClockGetHostTimeClock())} ?? pts
        let now=Int64(hostTime.seconds*1e6)
        func save(_ data:Data,_ ext:String){
            guard let folder else{return}
            let name="\(now)."+ext
            do{try data.write(to:folder.appendingPathComponent(name),options:.atomic)
                received(["type":"frame","us":now,"pts":pts.value,"scale":pts.timescale,"name":name])
            }catch{self.folder=nil;received(["type":"gap","text":"Capture could not be saved"])}
        }
        if let pixel=CMSampleBufferGetImageBuffer(sampleBuffer){
            let image=CIImage(cvPixelBuffer:pixel)
            func jpeg(_ scale:CGFloat,_ quality:Double)->Data? {
                context.jpegRepresentation(of:image.transformed(by:CGAffineTransform(scaleX:scale,y:scale)),colorSpace:CGColorSpaceCreateDeviceRGB(),options:[kCGImageDestinationLossyCompressionQuality as CIImageRepresentationOption:quality])
            }
            if snap,let data=jpeg(1,0.97){snap=false;ui(["type":"photo","data":data.base64EncodedString()])}
            if recordCamera,folder != nil,let data=jpeg(1,0.82){
                movie?.append(pixel,at:now)
                save(data,"jpg")
            }
            if now-stamp>83000,let data=jpeg(min(1,760/image.extent.width),0.65){stamp=now;ui(["type":"preview","data":data.base64EncodedString()])}
        }else{
            if now-meterStamp>66000,let channel=connection.audioChannels.first {
                meterStamp=now
                ui(["type":"level","value":min(1,max(0,(channel.averagePowerLevel+60)/60))])
            }
            if (recordMic && folder != nil) || question != nil,let block=CMSampleBufferGetDataBuffer(sampleBuffer){
                let n=CMBlockBufferGetDataLength(block)
                var d=Data(count:n)
                _=d.withUnsafeMutableBytes{CMBlockBufferCopyDataBytes(block,atOffset:0,dataLength:n,destination:$0.baseAddress!)}
                question?.append(d)
                if recordMic {save(d,"pcm")}
            }
        }
    }
}
