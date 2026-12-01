// Makes the Benchcraft icon: the original logo, unchanged, scaled and cropped on a white tile.
// Usage: swift desktop/make-icon.swift desktop/brand/logo-square.png <app-icon.png> <flat-mark.png> [clear-mark.png]
//   app-icon.png  1024 px on Apple's grid (824 px tile, shadow), for `npx tauri icon`
//   flat-mark.png 256 px, the tile alone with no margin or shadow, for the page (web/logo-mark.png)
import AppKit

let args = CommandLine.arguments
let src = NSImage(contentsOfFile: args[1])!
let W = CGFloat(src.representations[0].pixelsWide), H = CGFloat(src.representations[0].pixelsHigh)

// Measured from logo-square.png (720 px, top-left origin).
let bHeight: CGFloat = 324     // B ink, rows 125..448
let stemCX: CGFloat = 359.0    // stem edge 218.5 .. bowl 499.6, the B's visual middle
let bboxCY: CGFloat = 287.0
let keepRows: CGFloat = 480    // the wordmark starts at row 515 and is left out
let lastNavy: CGFloat = 136    // the incoming line is flat navy up to here

// The chosen option ("d"): the B is 70% of the tile's height, 48 px right of its middle,
// and the line is cut square in its navy part with a small white gap before the tile edge.
let pct: CGFloat = 0.70, shift: CGFloat = 48
let s1024 = 824 * pct / bHeight
let gap = 512 + (lastNavy - stemCX) * s1024 + 12 - 100
let lineStart = stemCX + (100 + gap - 512 - shift) / s1024

func newRep(_ n: CGFloat) -> NSBitmapImageRep {
    NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(n), pixelsHigh: Int(n), bitsPerSample: 8,
                     samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
                     bytesPerRow: 0, bitsPerPixel: 0)!
}

// r is the full 1024-grid square; the tile is its middle 824 px.
func drawTile(in r: NSRect, shadow: Bool) {
    let k = r.width / 1024
    let body = NSRect(x: r.minX + 100 * k, y: r.minY + 100 * k, width: 824 * k, height: 824 * k)
    let tile = NSBezierPath(roundedRect: body, xRadius: 185 * k, yRadius: 185 * k)
    NSGraphicsContext.saveGraphicsState()
    if shadow {
        let sh = NSShadow()
        sh.shadowColor = NSColor.black.withAlphaComponent(0.28)
        sh.shadowOffset = NSSize(width: 0, height: -10 * k)
        sh.shadowBlurRadius = 24 * k
        sh.set()
    }
    NSColor.white.setFill()
    tile.fill()
    NSGraphicsContext.restoreGraphicsState()

    NSGraphicsContext.saveGraphicsState()
    tile.addClip()
    let s = s1024 * k
    let cx = r.midX + shift * k, cy = r.midY
    let left = cx + (lineStart - stemCX) * s
    let bottom = cy + bboxCY * s - keepRows * s
    NSGraphicsContext.current?.imageInterpolation = .high
    src.draw(in: NSRect(x: left, y: bottom, width: (W - lineStart) * s, height: keepRows * s),
             from: NSRect(x: lineStart, y: H - keepRows, width: W - lineStart, height: keepRows),
             operation: .sourceOver, fraction: 1)
    NSGraphicsContext.restoreGraphicsState()
}

func render(_ n: CGFloat, flat: Bool, to path: String) {
    let rep = newRep(n)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    if flat {
        // Grow the grid so the 824 px tile fills the whole image.
        let full = n * 1024 / 824
        drawTile(in: NSRect(x: -100 * full / 1024, y: -100 * full / 1024, width: full, height: full), shadow: false)
    } else {
        drawTile(in: NSRect(x: 0, y: 0, width: n, height: n), shadow: true)
    }
    NSGraphicsContext.restoreGraphicsState()
    try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: path))
}

// The flat mark with its white turned clear (colour-to-alpha against white), for light backgrounds.
// Each pixel keeps the exact colour it shows on white, so the artwork looks the same.
func clearWhite(_ inPath: String, to outPath: String) {
    let rep = NSBitmapImageRep(data: try! Data(contentsOf: URL(fileURLWithPath: inPath)))!
    let w = rep.pixelsWide, h = rep.pixelsHigh
    let out = newRep(CGFloat(w))
    for y in 0..<h { for x in 0..<w {
        let c = rep.colorAt(x: x, y: y)!.usingColorSpace(.deviceRGB)!
        let a0 = c.alphaComponent
        if a0 == 0 { out.setColor(NSColor(deviceRed: 0, green: 0, blue: 0, alpha: 0), atX: x, y: y); continue }
        let r = c.redComponent, g = c.greenComponent, b = c.blueComponent
        let a = max(1 - r, 1 - g, 1 - b)
        if a <= 0.004 { out.setColor(NSColor(deviceRed: 0, green: 0, blue: 0, alpha: 0), atX: x, y: y); continue }
        let un = { (v: CGFloat) in min(1, max(0, (v - (1 - a)) / a)) }
        out.setColor(NSColor(deviceRed: un(r), green: un(g), blue: un(b), alpha: a * a0), atX: x, y: y)
    } }
    try! out.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: outPath))
}

render(1024, flat: false, to: args[2])
render(256, flat: true, to: args[3])
if args.count > 4 { clearWhite(args[3], to: args[4]) }
print("ok")
