import WebKit

// Only the host page can request a recording, by its Salamander zone number.
final class PianoSample: NSObject, WKScriptMessageHandlerWithReply {
    let folder: URL
    init(folder: URL) { self.folder = folder }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, let index = message.body as? Int, (0..<480).contains(index)
        else { replyHandler(nil, "Unknown piano sample"); return }
        let recording = LivePiano.sample(index)
        let url = folder.appendingPathComponent(recording.name)
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let mp3 = try Data(contentsOf: url).base64EncodedString()
                DispatchQueue.main.async { replyHandler(["mp3": mp3, "start": recording.start], nil) }
            } catch {
                DispatchQueue.main.async { replyHandler(nil, error.localizedDescription) }
            }
        }
    }
}
