import AVFoundation
import CoreAudio

// Offline inspection of a muted run. Record the first non-silent sample in each
// sampler render block, before the zero-gain mixer. Never change the system route.
struct Block {
    var host:UInt64=0, render:UInt64=0, frames:UInt32=0, onset:Int = -1
}
final class Log {
    let blocks=UnsafeMutablePointer<Block>.allocate(capacity:100000)
    var count=0
    deinit {blocks.deallocate()}
}
@main struct Latency {
    static func main() throws {
        var tb=mach_timebase_info_data_t()
        mach_timebase_info(&tb)
        func ms(_ t:UInt64)->Double {Double(t)*Double(tb.numer)/Double(tb.denom)/1e6}
        let samples=URL(fileURLWithPath:"samples",isDirectory:true)
        let piano=try LivePiano.salamander(in:samples)
        let live=try LivePiano(output:CommandLine.arguments.dropFirst().first ?? "",piano:piano)
        let log=Log()
        let rate=live.piano.outputFormat(forBus:0).sampleRate
        let result=AudioUnitAddRenderNotify(live.piano.audioUnit,{ ctx,flags,time,_,frames,data in
            guard flags.pointee.contains(.unitRenderAction_PostRender),
                let samples=data?.pointee.mBuffers.mData?.assumingMemoryBound(to:Float.self) else{return noErr}
            let log=Unmanaged<Log>.fromOpaque(ctx).takeUnretainedValue()
            if log.count>=100000 {return noErr}
            var block=Block(host:time.pointee.mHostTime,render:mach_absolute_time(),frames:frames)
            for i in 0..<Int(frames) where abs(samples[i])>0.0001 {block.onset=i;break}
            log.blocks[log.count]=block
            log.count+=1
            return noErr
        },Unmanaged.passUnretained(log).toOpaque())
        precondition(result==noErr && live.engine.mainMixerNode.outputVolume==0)
        try live.start(level:0)
        let sink=live.engine.outputNode
        var device=AudioDeviceID(0),size:UInt32=4
        AudioUnitGetProperty(sink.audioUnit!,kAudioOutputUnitProperty_CurrentDevice,kAudioUnitScope_Global,0,&device,&size)
        func get(_ key:UInt32,_ scope:UInt32=kAudioObjectPropertyScopeGlobal)->UInt32 {
            var addr=AudioObjectPropertyAddress(mSelector:key,mScope:scope,mElement:0),v:UInt32=0,n:UInt32=4
            AudioObjectGetPropertyData(device,&addr,0,nil,&n,&v)
            return v
        }
        var name:Unmanaged<CFString>?,n=UInt32(MemoryLayout<CFString>.size)
        var addr=AudioObjectPropertyAddress(mSelector:kAudioObjectPropertyName,mScope:kAudioObjectPropertyScopeGlobal,mElement:0)
        AudioObjectGetPropertyData(device,&addr,0,nil,&n,&name)
        print(name!.takeRetainedValue(),rate,"Hz, buffer",get(kAudioDevicePropertyBufferFrameSize),"latency",get(kAudioDevicePropertyLatency,kAudioDevicePropertyScopeOutput),"safety",get(kAudioDevicePropertySafetyOffset,kAudioDevicePropertyScopeOutput),"presentation ms",sink.presentationLatency*1000)
        Thread.sleep(forTimeInterval:0.4)
        let q=DispatchQueue(label:"piano.midi",qos:.userInteractive)
        var trials=[UInt64]()
        for i in 0..<40 {
            let key=UInt8(48+i%25)
            trials.append(mach_absolute_time())
            q.async {live.receive(0x90,[key,90])}
            usleep(95000)
            q.sync {live.receive(0x80,[key,0])}
            // Let the damper release finish without resetting the running unit.
            usleep(UInt32.random(in:410000...460000))
        }
        live.engine.stop()
        let blocks=Array(UnsafeBufferPointer(start:log.blocks,count:log.count))
        print("blocks",blocks.count,"audible before mute",blocks.filter{$0.onset>=0}.count)
        var render=[Double](),scheduled=[Double]()
        for t in trials {
            let i=blocks.firstIndex{$0.render>=t && $0.onset>=0}
            guard let i=i,i>0,blocks[i-1].onset<0,ms(blocks[i].render)-ms(t)<90 else{continue}
            let b=blocks[i]
            render.append(ms(b.render)-ms(t))
            scheduled.append(ms(b.host)-ms(t)+1000*Double(b.onset)/rate)
        }
        for (title,v) in [("first rendered buffer",render),("first sample host timestamp",scheduled)] where !v.isEmpty{
            let x=v.sorted()
            print(title,"n",x.count,"min/median/p95/max ms",[x[0],x[x.count/2],x[Int(Double(x.count-1)*0.95)],x.last!].map{String(format:"%.3f",$0)})
        }
    }
}
