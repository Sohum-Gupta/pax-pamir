// Pax Pamir as a Mac app: a window around the table that web/ draws. It runs
// "Play Pax Pamir.command --app", which updates the game and hosts it, for as
// long as the app is open. How the two talk is described in scripts/play.js.
//
// The game is not in the app but in its own folder, a git clone, so that an
// update reaches both. mac/build.sh makes the app.
import AppKit
import WebKit

let support = FileManager.default.homeDirectoryForCurrentUser
  .appendingPathComponent("Library/Application Support/Pax Pamir")
let gameFolder =
  ProcessInfo.processInfo.environment["PAX_PAMIR_GAME"].map { URL(fileURLWithPath: $0) }
  ?? support.appendingPathComponent("game")
let tileBlue = NSColor(srgbRed: 0.04, green: 0.17, blue: 0.26, alpha: 1)

/// The program that hosts the game.
final class Host {
  var onLine: (String) -> Void = { _ in }
  var onStop: () -> Void = {}
  private let process = Process()
  private let input = Pipe()
  private var rest = Data()

  func start() throws {
    let output = Pipe()
    process.executableURL = URL(fileURLWithPath: "/bin/bash")
    process.arguments = [
      gameFolder.appendingPathComponent("Play Pax Pamir.command").path, "--app",
    ]
    var environment = ProcessInfo.processInfo.environment
    // Apps do not get the PATH that Terminal has.
    environment["PATH"] =
      "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
    process.environment = environment
    process.standardInput = input
    process.standardOutput = output
    process.standardError = Host.log()
    output.fileHandleForReading.readabilityHandler = { [weak self] handle in
      let data = handle.availableData
      if data.isEmpty { handle.readabilityHandler = nil }
      DispatchQueue.main.async { self?.read(data) }
    }
    process.terminationHandler = { [weak self] _ in
      DispatchQueue.main.async { self?.onStop() }
    }
    try process.run()
  }

  func send(_ word: String) {
    try? input.fileHandleForWriting.write(contentsOf: Data("\(word)\n".utf8))
  }

  /// Stops it, and gives it a moment to close the saved tables.
  func stop() {
    onStop = {}
    guard process.isRunning else { return }
    process.terminate()
    let patience = Date(timeIntervalSinceNow: 3)
    while process.isRunning && Date() < patience { usleep(20_000) }
  }

  private func read(_ data: Data) {
    rest.append(data)
    while let end = rest.firstIndex(of: 10) {
      let line = String(decoding: rest[rest.startIndex..<end], as: UTF8.self)
      rest = Data(rest[rest.index(after: end)...])
      if !line.isEmpty { onLine(line) }
    }
  }

  private static func log() -> FileHandle {
    // Beside the saved tables, which are elsewhere during a check.
    let folder =
      ProcessInfo.processInfo.environment["DATA_DIR"].map { URL(fileURLWithPath: $0) } ?? support
    let file = folder.appendingPathComponent("app.log")
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    FileManager.default.createFile(atPath: file.path, contents: nil)
    return FileHandle(forWritingAtPath: file.path) ?? .nullDevice
  }
}

final class App: NSObject, NSApplicationDelegate {
  var window: NSWindow!
  var web: WKWebView!
  private var host: Host?
  private(set) var home: URL?
  private var visiting: URL?
  private var guests = false
  private var fromBrowser: String?
  private var lastWords = ""
  private var titleWatch: NSKeyValueObservation?
  private var staysAwake: NSObjectProtocol?

  private let status = NSTextField(wrappingLabelWithString: "")
  private let retry = NSButton(title: "Try Again", target: nil, action: #selector(startHost))
  private var waiting: NSView!

  // MARK: Starting and stopping

  func applicationDidFinishLaunching(_: Notification) {
    NSApp.mainMenu = menus()
    makeWindow()
    startHost()
    // Behind other windows macOS slows an app down, and "your turn" comes late.
    staysAwake = ProcessInfo.processInfo.beginActivity(
      options: .userInitiatedAllowingIdleSystemSleep, reason: "A game is being hosted")
    NSApp.activate(ignoringOtherApps: true)
  }

  @objc func startHost() {
    web.isHidden = true
    waiting.isHidden = false
    retry.isHidden = true
    status.stringValue = "Setting the table..."
    guard FileManager.default.fileExists(atPath: gameFolder.path) else {
      return failed("The game's own folder is missing. It belongs at \(gameFolder.path).")
    }
    let host = Host()
    host.onLine = { [weak self] in self?.heard($0) }
    host.onStop = { [weak self] in
      self?.host = nil
      self?.home = nil
      self?.guests = false
      self?.failed(self?.lastWords ?? "")
    }
    do {
      try host.start()
      self.host = host
    } catch {
      failed(error.localizedDescription)
    }
  }

  private func failed(_ why: String) {
    web.isHidden = true
    waiting.isHidden = false
    status.stringValue = "The game stopped.\n\(why)"
    retry.isHidden = false
  }

  private func heard(_ line: String) {
    let parts = line.split(separator: " ", maxSplits: 1).map(String.init)
    let rest = parts.count > 1 ? parts[1] : ""
    switch parts.first {
    case "@ready":
      home = URL(string: rest)
      goHome()
      updateApp()
    case "@guests":
      guests = rest == "yes"
    case "@browser":
      if rest == "busy" {
        tell(
          "Another program is in the way",
          "It uses port 3000, where the game was in your browser. Close it and try again.")
      } else {
        fromBrowser = rest
        goHome()
        NSApp.activate(ignoringOtherApps: true)
      }
    default:
      lastWords = line
      status.stringValue = line
    }
  }

  /// Makes a new app in the background when an update changed the app itself.
  /// It is there the next time the app opens.
  private func updateApp() {
    let build = Process()
    build.executableURL = URL(fileURLWithPath: "/bin/bash")
    build.arguments = [
      gameFolder.appendingPathComponent("mac/build.sh").path, "--update",
      Bundle.main.bundlePath,
    ]
    build.standardOutput = FileHandle.nullDevice
    build.standardError = FileHandle.nullDevice
    try? build.run()
  }

  func applicationShouldTerminateAfterLastWindowClosed(_: NSApplication) -> Bool { true }

  func windowShouldClose(_: NSWindow) -> Bool { mayQuit() }

  func applicationShouldTerminate(_: NSApplication) -> NSApplication.TerminateReply {
    // Closing the window has asked already.
    !window.isVisible || mayQuit() ? .terminateNow : .terminateCancel
  }

  private func mayQuit() -> Bool {
    guard guests else { return true }
    let alert = NSAlert()
    alert.messageText = "Friends are at your table"
    alert.informativeText =
      "The game runs on this Mac, so quitting stops it for them too. It is saved, and their seats need a new link next time."
    alert.addButton(withTitle: "Keep Playing")
    alert.addButton(withTitle: "Quit")
    return alert.runModal() == .alertSecondButtonReturn
  }

  func applicationWillTerminate(_: Notification) { host?.stop() }

  // MARK: Where the window is

  @objc func goHome() {
    visiting = nil
    window.subtitle = ""
    guard let home else { return }
    web.load(URLRequest(url: home))
  }

  @objc func join() {
    let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 380, height: 24))
    field.placeholderString = "https://"
    let copied = NSPasteboard.general.string(forType: .string) ?? ""
    if tableLink(copied)?.fragment != nil { field.stringValue = copied }
    let alert = NSAlert()
    alert.messageText = "Join a friend's table"
    alert.informativeText = "Paste the link they sent you, or the address of a server that is always on."
    alert.accessoryView = field
    alert.addButton(withTitle: "Join")
    alert.addButton(withTitle: "Cancel")
    alert.window.initialFirstResponder = field
    guard alert.runModal() == .alertFirstButtonReturn else { return }
    guard let link = tableLink(field.stringValue) else {
      return tell(
        "That link does not work here", "It should start with https:// and be copied in full.")
    }
    visiting = link
    window.subtitle = "At \(link.host ?? "a friend's table")"
    web.isHidden = false
    waiting.isHidden = true
    // A link that differs only after the # would not load the page again.
    if web.url?.host == link.host { web.load(URLRequest(url: URL(string: "about:blank")!)) }
    web.load(URLRequest(url: link))
  }

  func tableLink(_ text: String) -> URL? {
    guard let url = URL(string: text.trimmingCharacters(in: .whitespacesAndNewlines)),
      ["https", "http"].contains(url.scheme), url.host != nil
    else { return nil }
    // Without a table it can only be the start page of a server.
    guard let place = url.fragment else { return url.scheme == "https" ? url : nil }
    return ["join=", "seat=", "table="].contains(where: place.hasPrefix) ? url : nil
  }

  @objc func bringTables() { host?.send("browser") }
  @objc func reload() { web.reload() }
  @objc func zoomIn() { web.pageZoom = min(web.pageZoom * 1.1, 2) }
  @objc func zoomOut() { web.pageZoom = max(web.pageZoom / 1.1, 0.5) }
  @objc func actualSize() { web.pageZoom = 1 }

  func tell(_ title: String, _ text: String) {
    let alert = NSAlert()
    alert.messageText = title
    alert.informativeText = text
    alert.runModal()
  }

  /// Adds what a browser held to what this window holds, which wins.
  private func takeFromBrowser() {
    guard let held = fromBrowser else { return }
    fromBrowser = nil
    let script = """
      const theirs = JSON.parse(held);
      for (const [key, value] of Object.entries(theirs)) {
        if (!key.startsWith("pax-pamir-")) continue;
        const ours = localStorage.getItem(key);
        if (key === "pax-pamir-seats")
          localStorage.setItem(key, JSON.stringify(
            { ...JSON.parse(value), ...JSON.parse(ours ?? "{}") }));
        else if (ours === null) localStorage.setItem(key, value);
      }
      location.reload();
      """
    web.callAsyncJavaScript(
      script, arguments: ["held": held], in: nil, in: .page, completionHandler: nil)
  }

  // MARK: The window and its menus

  private func makeWindow() {
    let settings = WKWebViewConfiguration()
    settings.mediaTypesRequiringUserActionForPlayback = []
    #if CHECK
      settings.websiteDataStore = .nonPersistent()
    #endif
    web = WKWebView(frame: .zero, configuration: settings)
    web.navigationDelegate = self
    web.uiDelegate = self
    web.underPageBackgroundColor = tileBlue
    web.allowsMagnification = true

    // Straight from the app: asking macOS for it can hold everything up.
    let icon = NSImageView(image: Bundle.main.image(forResource: "icon") ?? NSImage())
    icon.widthAnchor.constraint(equalToConstant: 160).isActive = true
    icon.heightAnchor.constraint(equalToConstant: 160).isActive = true
    icon.imageScaling = .scaleProportionallyUpOrDown
    status.alignment = .center
    status.textColor = .white
    status.font = .systemFont(ofSize: 15)
    status.widthAnchor.constraint(lessThanOrEqualToConstant: 460).isActive = true
    retry.target = self
    let stack = NSStackView(views: [icon, status, retry])
    stack.orientation = .vertical
    stack.spacing = 18
    waiting = stack

    window = NSWindow(
      contentRect: NSRect(x: 0, y: 0, width: 1440, height: 900),
      styleMask: [.titled, .closable, .miniaturizable, .resizable],
      backing: .buffered, defer: false)
    window.title = "Pax Pamir"
    // Narrower, the page changes to its layout for phones and tablets.
    window.minSize = NSSize(width: 1000, height: 600)
    window.appearance = NSAppearance(named: .darkAqua)
    window.titlebarAppearsTransparent = true
    window.backgroundColor = tileBlue
    window.collectionBehavior = .fullScreenPrimary
    window.isReleasedWhenClosed = false
    window.delegate = self
    let content = window.contentView!
    for view in [web!, stack] as [NSView] {
      view.translatesAutoresizingMaskIntoConstraints = false
      content.addSubview(view)
    }
    NSLayoutConstraint.activate([
      web.topAnchor.constraint(equalTo: content.topAnchor),
      web.bottomAnchor.constraint(equalTo: content.bottomAnchor),
      web.leadingAnchor.constraint(equalTo: content.leadingAnchor),
      web.trailingAnchor.constraint(equalTo: content.trailingAnchor),
      stack.centerXAnchor.constraint(equalTo: content.centerXAnchor),
      stack.centerYAnchor.constraint(equalTo: content.centerYAnchor),
    ])
    window.center()
    #if !CHECK
      window.setFrameAutosaveName("table")
    #endif
    window.makeKeyAndOrderFront(nil)

    // The page changes its title when it is your turn and you look elsewhere.
    titleWatch = web.observe(\.title) { [weak self] web, _ in
      guard let self, !NSApp.isActive, let title = web.title, !title.isEmpty,
        title != self.window.title, NSApp.dockTile.badgeLabel == nil
      else { return }
      NSApp.dockTile.badgeLabel = "!"
      NSApp.requestUserAttention(.informationalRequest)
    }
  }

  func applicationDidBecomeActive(_: Notification) { NSApp.dockTile.badgeLabel = nil }

  private func menus() -> NSMenu {
    let bar = NSMenu()
    func add(_ title: String, _ items: [NSMenuItem]) -> NSMenu {
      let menu = NSMenu(title: title)
      menu.items = items
      let holder = NSMenuItem()
      holder.submenu = menu
      bar.addItem(holder)
      return menu
    }
    func item(
      _ title: String, _ action: Selector, _ key: String = "",
      _ flags: NSEvent.ModifierFlags = .command
    ) -> NSMenuItem {
      let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
      item.keyEquivalentModifierMask = flags
      return item
    }
    _ = add(
      "Pax Pamir",
      [
        item("About Pax Pamir", #selector(NSApplication.orderFrontStandardAboutPanel(_:))),
        .separator(),
        item("Hide Pax Pamir", #selector(NSApplication.hide(_:)), "h"),
        item(
          "Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h",
          [.command, .option]),
        .separator(),
        item("Quit Pax Pamir", #selector(NSApplication.terminate(_:)), "q"),
      ])
    _ = add(
      "Table",
      [
        item("Your Own Tables", #selector(goHome), "h", [.command, .shift]),
        item("Join with a Link...", #selector(join), "j"),
        .separator(),
        item("Bring Tables from Browser", #selector(bringTables)),
        .separator(),
        item("Close Window", #selector(NSWindow.performClose(_:)), "w"),
      ])
    _ = add(
      "Edit",
      [
        item("Undo", Selector(("undo:")), "z"),
        item("Redo", Selector(("redo:")), "z", [.command, .shift]),
        .separator(),
        item("Cut", #selector(NSText.cut(_:)), "x"),
        item("Copy", #selector(NSText.copy(_:)), "c"),
        item("Paste", #selector(NSText.paste(_:)), "v"),
        item("Select All", #selector(NSText.selectAll(_:)), "a"),
      ])
    _ = add(
      "View",
      [
        item("Reload", #selector(reload), "r"),
        .separator(),
        item("Actual Size", #selector(actualSize), "0"),
        item("Zoom In", #selector(zoomIn), "+"),
        item("Zoom Out", #selector(zoomOut), "-"),
        .separator(),
        item(
          "Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
      ])
    NSApp.windowsMenu = add(
      "Window",
      [
        item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"),
        item("Zoom", #selector(NSWindow.performZoom(_:))),
      ])
    return bar
  }
}

extension App: NSWindowDelegate, NSMenuItemValidation {
  func validateMenuItem(_ item: NSMenuItem) -> Bool {
    switch item.action {
    case #selector(goHome), #selector(bringTables): return home != nil
    case #selector(reload), #selector(zoomIn), #selector(zoomOut), #selector(actualSize):
      return !web.isHidden
    default: return true
    }
  }
}

// MARK: What the page may do

extension App: WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
  func webView(
    _: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler decide: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    if action.shouldPerformDownload { return decide(.download) }
    guard let url = action.request.url else { return decide(.cancel) }
    let ours = [home, visiting].contains { $0?.host == url.host && $0?.port == url.port }
    if ours || url.scheme == "about" { return decide(.allow) }
    // Other websites belong in the browser.
    decide(.cancel)
    openOutside(url)
  }

  func webView(
    _: WKWebView, createWebViewWith _: WKWebViewConfiguration, for action: WKNavigationAction,
    windowFeatures _: WKWindowFeatures
  ) -> WKWebView? {
    if let url = action.request.url { openOutside(url) }
    return nil
  }

  private func openOutside(_ url: URL) {
    if ["https", "http"].contains(url.scheme) { NSWorkspace.shared.open(url) }
  }

  func webView(_ web: WKWebView, didFinish _: WKNavigation!) {
    guard web.url?.scheme != "about" else { return }
    web.isHidden = false
    waiting.isHidden = true
    window.makeFirstResponder(web)
    if visiting == nil { takeFromBrowser() }
  }

  func webView(
    _: WKWebView, didFailProvisionalNavigation _: WKNavigation!, withError error: Error
  ) {
    // Another page took its place.
    if (error as NSError).code == NSURLErrorCancelled { return }
    if visiting != nil {
      tell(
        "The table could not be reached",
        "Your friend's game may be closed, or its address has changed. Ask them for a new link.")
      goHome()
    } else {
      failed(error.localizedDescription)
    }
  }

  func webViewWebContentProcessDidTerminate(_ web: WKWebView) { web.reload() }

  func webView(_: WKWebView, navigationAction _: WKNavigationAction, didBecome download: WKDownload)
  {
    download.delegate = self
  }

  func download(
    _: WKDownload, decideDestinationUsing _: URLResponse, suggestedFilename name: String,
    completionHandler done: @escaping (URL?) -> Void
  ) {
    let panel = NSSavePanel()
    panel.nameFieldStringValue = name
    panel.beginSheetModal(for: window) { answer in
      guard answer == .OK, let url = panel.url else { return done(nil) }
      // The panel has asked about replacing. A download never replaces a file.
      try? FileManager.default.removeItem(at: url)
      done(url)
    }
  }
}

let app = App()
NSApplication.shared.setActivationPolicy(.regular)
NSApp.delegate = app
#if CHECK
  startCheck(app)
#endif
NSApp.run()
