import Cocoa
import CoreGraphics

let typeKeys: [CGKeyCode] = {
    var keys: [CGKeyCode] = [51, 48, 36, 49] // delete, tab, return, space
    keys += [18, 19, 20, 21, 23, 22, 26, 28, 25, 29] // digits 1-9, 0
    keys += [0, 11, 8, 2, 14, 3, 5, 4, 34, 38, 40, 37, 46, 45, 31, 35, 12, 15, 1, 17, 32, 9, 13, 7, 16, 6] // A-Z
    keys += [82, 83, 84, 85, 86, 87, 88, 89, 91, 92, 65, 67, 69, 75, 78, 81] // keypad
    keys += [27, 24, 33, 30, 42, 41, 39, 43, 47, 44] // punctuation
    return keys
}()

var wasDown = Array(repeating: false, count: typeKeys.count)
var lastType = Date.distantPast
var lastLine = ""

func cursorPoint() -> (Int, Int) {
    let mouse = NSEvent.mouseLocation
    let primary = NSScreen.screens.first(where: { $0.frame.origin == .zero }) ?? NSScreen.main
    let height = primary?.frame.height ?? 0
    return (Int(mouse.x.rounded()), Int((height - mouse.y).rounded()))
}

func typingEdge() -> Bool {
    var edge = false
    for i in 0..<typeKeys.count {
        let down = CGEventSource.keyState(.combinedSessionState, key: typeKeys[i])
        if down && !wasDown[i] { edge = true }
        wasDown[i] = down
    }
    return edge
}

while true {
    let point = cursorPoint()
    let down = CGEventSource.buttonState(.combinedSessionState, button: .left) ? 1 : 0
    if typingEdge() { lastType = Date() }
    let typing = Date().timeIntervalSince(lastType) < 0.75 ? 1 : 0
    let line = "app \(point.0) \(point.1) \(down) \(typing)"
    if line != lastLine {
        print(line)
        fflush(stdout)
        lastLine = line
    }
    Thread.sleep(forTimeInterval: 0.016)
}
