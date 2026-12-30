// SPDX-License-Identifier: GPL-3.0-only
// One bounded Chrome Native Messaging request per process. No networking.
import Foundation
import Translation

private let host = "org.qingyi.translate"
private struct Request: Decodable { let texts: [String] }
private struct Reply: Encodable {
    var values: [String]? = nil
    var error: String? = nil
}
private enum Invalid: Error { case frame }

private func readExactly(_ count: Int) throws -> Data {
    var data = Data()
    while data.count < count {
        guard let chunk = try FileHandle.standardInput.read(upToCount: count - data.count),
              !chunk.isEmpty else { throw Invalid.frame }
        data.append(chunk)
    }
    return data
}

private func readRequest() throws -> [String] {
    let header = try readExactly(4)
    let size = Int(header.withUnsafeBytes { $0.loadUnaligned(as: UInt32.self) })
    guard (1...65536).contains(size) else { throw Invalid.frame }
    let texts = try JSONDecoder().decode(Request.self, from: readExactly(size)).texts
    guard (1...8).contains(texts.count),
          texts.allSatisfy({ !$0.isEmpty && $0.utf16.count <= 3200 }),
          texts.reduce(0, { $0 + $1.utf16.count }) <= 4800 else { throw Invalid.frame }
    return texts
}

@MainActor
private func translate(_ texts: [String]) async -> Reply {
    let source = Locale.Language(identifier: "en")
    let target = Locale.Language(identifier: "zh-Hans")
    let status = await LanguageAvailability().status(from: source, to: target)
    guard case .installed = status else { return Reply(error: "languages") }
    let session = TranslationSession(installedSource: source, target: target)
    var values = [String]()
    do {
        for text in texts {
            let response = try await session.translate(text)
            values.append(response.targetText)
        }
        return Reply(values: values)
    } catch { return Reply(error: "translation") }
}

@main
struct TranslateHost {
    @MainActor static func main() async throws {
        let args = CommandLine.arguments
        if args.count == 4 && args[1] == "--manifest" {
            let config: [String: Any] = [
                "name": host, "type": "stdio", "description": "Qingyi Apple Translation",
                "path": args[2], "allowed_origins": ["chrome-extension://" + args[3] + "/"]
            ]
            let json = try JSONSerialization.data(withJSONObject: config)
            try FileHandle.standardOutput.write(contentsOf: json)
            return
        }
        if args.count == 2 && args[1] == "--test" {
            let result = await translate(["Good morning."])
            if let sample = result.values?.first { print(sample); return }
            print("Apple 翻译不可用，请检查英中语言包。")
            exit(1)
        }
        guard args.count >= 2, args[1].hasPrefix("chrome-extension://") else { exit(1) }
        let response: Reply
        do { response = await translate(try readRequest()) }
        catch { response = Reply(error: "input") }
        let data = try JSONEncoder().encode(response)
        guard data.count <= 1_048_576 else { exit(1) }
        var size = UInt32(data.count)
        var frame = withUnsafeBytes(of: &size) { Data($0) }
        frame.append(data)
        try FileHandle.standardOutput.write(contentsOf: frame)
    }
}
