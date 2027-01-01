import AVFoundation
import CoreAudio

// The live signal stays in CoreMIDI / Core Audio, independent of the lesson or recorder.
final class LivePiano {
    let engine = AVAudioEngine()
    let piano: AVAudioUnitSampler
    let output: String
    init(output: String, piano: AVAudioUnitSampler) throws {
        self.piano = piano
        self.output = output
        let sink = engine.outputNode
        if !output.isEmpty {
            var addr = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyTranslateUIDToDevice,
                mScope: kAudioObjectPropertyScopeGlobal, mElement: 0)
            var uid = output as CFString
            var device = AudioDeviceID(0), size = UInt32(MemoryLayout<AudioDeviceID>.size)
            let status = withUnsafePointer(to: &uid) { p in
                AudioObjectGetPropertyData(1, &addr, UInt32(MemoryLayout<CFString>.size), p, &size, &device)
            }
            guard status == noErr, device != 0, let unit = sink.audioUnit,
                  AudioUnitSetProperty(unit, kAudioOutputUnitProperty_CurrentDevice, kAudioUnitScope_Global, 0, &device, size) == noErr
            else {throw NSError(domain:"Piano output", code:1)}
        }
        // Request a short IO quantum for this process while the live instrument is active.
        // The system default output selection is left alone.
        if let unit = sink.audioUnit {
            var device = AudioDeviceID(0), size = UInt32(MemoryLayout<AudioDeviceID>.size)
            if AudioUnitGetProperty(unit,kAudioOutputUnitProperty_CurrentDevice,kAudioUnitScope_Global,0,&device,&size) == noErr {
                var addr = AudioObjectPropertyAddress(mSelector:kAudioDevicePropertyBufferFrameSize,
                    mScope:kAudioObjectPropertyScopeGlobal,mElement:0)
                var frames:UInt32 = 64
                AudioObjectSetPropertyData(device,&addr,0,nil,size,&frames)
            }
        }
        engine.attach(piano)
        let format = AVAudioFormat(standardFormatWithSampleRate:sink.outputFormat(forBus:0).sampleRate,channels:2)
        engine.connect(piano, to: engine.mainMixerNode, format: format)
        engine.mainMixerNode.outputVolume = 0
        engine.prepare()
    }
    func start(level: Float) throws {
        if !engine.isRunning {
            // A sampler can start successfully with just Apple's default sine wave.
            // Keep the mixer muted until the actual loaded instrument is verified.
            engine.mainMixerNode.outputVolume = 0
            try engine.start()
            let state = piano.auAudioUnit.fullState
            let instrument = state?["Instrument"] as? [String: Any]
            let layer = (instrument?["Layers"] as? [[String: Any]])?.first
            guard (state?["file-references"] as? [String: Any])?.count == Self.starts.count,
                  (layer?["Zones"] as? [[String: Any]])?.count == Self.starts.count else {
                engine.stop()
                throw CocoaError(.fileReadCorruptFile)
            }
        }
        engine.mainMixerNode.outputVolume = level
    }
    func pause() {
        silence()
        engine.pause()
    }
    func stop() {
        engine.stop()
        piano.reset()
        engine.detach(piano)
    }
    func silence() {
        // A unit reset races the sampler's streaming voices while rendering.
        piano.sendController(64, withValue: 0, onChannel: 0)
        piano.sendController(123, withValue: 0, onChannel: 0)
    }
    func receive(_ status: UInt8, _ data: [UInt8]) {
        switch status >> 4 {
        case 9 where data[1] > 0: piano.startNote(data[0], withVelocity: data[1], onChannel: 0)
        case 8, 9: piano.stopNote(data[0], onChannel: 0)
        case 11: piano.sendController(data[0], withValue: data[1], onChannel: 0)
        default: break
        }
    }
}

// The same stereo recordings and key/velocity boundaries as the take renderer.
// The native sampler preloads the attacks and handles pitch, pedal and polyphony.
extension LivePiano {
    static func sample(_ index: Int) -> (name: String, start: Int) {
        let key = 21 + 3 * (index / 16)
        let name = ["C", "Ds", "Fs", "A"][key / 3 % 4] + String(key / 12 - 1)
        return ("\(name)v\(index % 16 + 1).mp3", starts[index])
    }

    static func salamander(in folder: URL) throws -> AVAudioUnitSampler {
        let sampler = AVAudioUnitSampler()
        try loadGrand(sampler, folder: folder)
        return sampler
    }

    static func loadGrand(_ sampler: AVAudioUnitSampler, folder: URL) throws {
        typealias Properties = [String: Any]
        // Finder can launch Piano with only 256 open files. Core Audio holds
        // the 480 sample files open to stream their tails. Raise only this
        // process's soft limit, leaving the system and hard limit alone.
        var limit = rlimit()
        if getrlimit(RLIMIT_NOFILE, &limit) == 0 && limit.rlim_cur < 1024 {
            limit.rlim_cur = min(1024, limit.rlim_max)
            if setrlimit(RLIMIT_NOFILE, &limit) != 0 {
                throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno))
            }
        }
        // Use the system sampler's own preset as the template for its layer,
        // modulation and envelopes. Resolve every file inside this app bundle.
        try sampler.loadAudioFiles(at: [folder.appendingPathComponent("C4v8.mp3")])
        guard var preset = sampler.auAudioUnit.fullState,
              var instrument = preset["Instrument"] as? Properties,
              var layer = (instrument["Layers"] as? [Properties])?.first,
              var connections = layer["Connections"] as? [Properties],
              var envelopes = layer["Envelopes"] as? [Properties],
              var stages = envelopes.first?["Stages"] as? [Properties] else {
            throw CocoaError(.fileReadCorruptFile)
        }
        var files = [String: String](), zones = [Properties]()
        for key in stride(from: 21, through: 108, by: 3) {
            for velocity in 1...16 {
                let id = zones.count, wave = 0x10000002 + id
                let recording = sample(id)
                files["Sample:\(wave)"] = folder.appendingPathComponent(recording.name).path
                zones.append([
                    "ID": id, "enabled": true, "waveform": wave, "loop enabled": false,
                    "root key": key, "min key": key == 21 ? 0 : key - 1,
                    "max key": key == 108 ? 127 : key + 1,
                    "min vel": (velocity - 1) * 8 + 1, "max vel": min(127, velocity * 8),
                    "sample start": recording.start
                ])
            }
        }
        // Velocity already selects a quieter or louder recording. Match the
        // renderer's additional velocity^0.45 gain instead of squaring it.
        for i in connections.indices where connections[i]["source"] as? Int == 301 {
            connections[i]["scale"] = -21.6
        }
        for i in stages.indices {
            switch stages[i]["stage"] as? Int {
            case 1: stages[i]["time"] = 0.0003  // soften the cut at the attack
            case 5: stages[i]["time"] = 0.55    // damper release in seconds
            default: break
            }
        }
        envelopes[0]["Stages"] = stages
        layer["Envelopes"] = envelopes
        layer["Connections"] = connections
        layer["Zones"] = zones
        instrument["Layers"] = [layer]
        preset["Instrument"] = instrument
        preset["file-references"] = files
        sampler.auAudioUnit.fullState = preset
        sampler.overallGain = -7
    }

    // Source frames at 44.1 kHz, one row per sampled key, v1 through v16.
    // Use the larger channel peak over the first 8192 frames as reference.
    // Start four frames before 4% of peak, at most 60 frames before 10%,
    // to keep the hammer attack without the variable recording lead-in.
    private static let starts = [
        269, 703, 881, 771, 481, 993, 588, 555, 541, 1062, 551, 479, 1059, 599, 271, 941, // A0
        1207, 2429, 1116, 1639, 1380, 1323, 1229, 1174, 1191, 815, 1706, 1508, 1754, 1765, 1532, 1614, // C1
        891, 737, 945, 1121, 605, 979, 721, 751, 721, 644, 707, 554, 702, 656, 672, 701, // Ds1
        634, 781, 934, 1164, 933, 909, 931, 961, 1063, 710, 905, 786, 782, 753, 957, 733, // Fs1
        208, 587, 303, 290, 330, 550, 453, 359, 269, 473, 420, 363, 312, 343, 345, 291, // A1
        509, 577, 614, 731, 541, 487, 610, 558, 554, 541, 543, 449, 452, 373, 376, 509, // C2
        518, 381, 518, 433, 312, 439, 427, 535, 471, 527, 529, 579, 524, 550, 521, 516, // Ds2
        799, 651, 772, 586, 610, 688, 499, 420, 623, 638, 546, 641, 703, 754, 772, 690, // Fs2
        691, 474, 558, 467, 569, 639, 576, 597, 624, 503, 609, 566, 555, 646, 524, 661, // A2
        721, 648, 786, 500, 699, 809, 686, 594, 720, 627, 702, 647, 694, 853, 730, 756, // C3
        736, 601, 664, 695, 609, 630, 647, 634, 688, 522, 588, 577, 668, 731, 651, 710, // Ds3
        595, 561, 504, 662, 840, 716, 610, 653, 656, 510, 591, 587, 596, 659, 487, 707, // Fs3
        467, 532, 491, 454, 660, 573, 512, 623, 573, 533, 598, 598, 664, 666, 561, 687, // A3
        629, 633, 569, 646, 511, 704, 715, 635, 665, 727, 587, 606, 690, 543, 667, 603, // C4
        597, 501, 556, 657, 707, 601, 591, 616, 553, 567, 630, 512, 527, 554, 542, 586, // Ds4
        458, 522, 596, 473, 531, 577, 623, 657, 663, 515, 559, 585, 401, 490, 556, 500, // Fs4
        551, 543, 522, 602, 593, 586, 498, 556, 583, 514, 544, 463, 566, 631, 513, 579, // A4
        486, 576, 511, 489, 496, 569, 565, 409, 571, 594, 698, 698, 495, 623, 605, 604, // C5
        539, 587, 479, 616, 626, 633, 560, 648, 632, 574, 617, 579, 544, 539, 598, 593, // Ds5
        474, 453, 567, 595, 542, 567, 589, 609, 628, 584, 647, 606, 547, 661, 596, 593, // Fs5
        438, 500, 516, 929, 668, 944, 333, 451, 326, 509, 351, 547, 801, 632, 324, 1356, // A5
        879, 1343, 1151, 657, 525, 640, 493, 659, 425, 441, 535, 507, 527, 424, 527, 519, // C6
        476, 613, 538, 500, 493, 511, 498, 568, 476, 437, 495, 561, 488, 544, 498, 523, // Ds6
        510, 484, 580, 550, 597, 538, 526, 559, 528, 665, 477, 537, 482, 509, 488, 527, // Fs6
        644, 573, 537, 513, 471, 555, 605, 525, 550, 450, 562, 491, 527, 623, 531, 531, // A6
        399, 599, 587, 457, 426, 606, 494, 506, 526, 514, 514, 549, 611, 496, 474, 457, // C7
        371, 589, 568, 596, 485, 383, 488, 644, 552, 667, 678, 510, 469, 520, 438, 442, // Ds7
        506, 414, 493, 580, 531, 620, 588, 625, 488, 505, 725, 553, 507, 539, 446, 665, // Fs7
        440, 549, 517, 545, 563, 516, 542, 574, 597, 573, 565, 588, 487, 578, 567, 567, // A7
        500, 522, 501, 546, 552, 515, 505, 599, 481, 529, 511, 480, 556, 498, 575, 609, // C8
    ]
}
