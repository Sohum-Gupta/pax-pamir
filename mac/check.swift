// Only in the app that `mac/build.sh --check` makes: opens a table as a person
// would, prints what it found, saves pictures of the page, and quits. It keeps
// nothing it stores, and needs its own PORT and DATA_DIR (see build.sh).
#if CHECK
  import AppKit
  import WebKit

  private let steps = """
    const until = async (find, what, seconds = 60) => {
      for (let i = 0; i < seconds * 10; i++) {
        const found = find();
        if (found) return found;
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error("never saw " + what);
    };
    if (step === "table") {
      (await until(() => document.querySelector("#host #myname"), "start")).value = "Ana";
      document.querySelector("#host button.go").click();
      await until(() => document.querySelector("#cover [data-do=bot]"), "lobby");
      const link = await until(() => document.querySelector("#link"), "link");
      return { link: link.value.replace(/#.*/, "#..."), clipboard: !!navigator.clipboard,
        secure: isSecureContext, seats: Object.keys(JSON.parse(localStorage["pax-pamir-seats"])).length };
    }
    if (step === "game") {
      document.querySelector("#cover [data-do=bot]").click();
      const start = await until(
        () => [...document.querySelectorAll("#cover button")].find((b) => /^Start/.test(b.textContent)), "start button");
      start.click();
      await until(() => !document.querySelector("#app").hidden, "the game");
      await new Promise((r) => setTimeout(r, 3000));
      return { regions: document.querySelectorAll("#map svg *").length,
        broken: [...document.images].filter((x) => x.complete && !x.naturalWidth).length,
        width: innerWidth, height: innerHeight, scrolls: document.documentElement.scrollHeight > innerHeight };
    }
    """

  func startCheck(_ app: App) {
    setvbuf(stdout, nil, _IONBF, 0)
    // The host stops by itself when the app is gone.
    DispatchQueue.global().asyncAfter(deadline: .now() + 120) {
      print("FAILED: it took more than 2 minutes. This is what it was doing:")
      let sample = Process()
      sample.executableURL = URL(fileURLWithPath: "/usr/bin/sample")
      sample.arguments = ["\(ProcessInfo.processInfo.processIdentifier)", "1", "-mayDie"]
      try? sample.run()
      sample.waitUntilExit()
      exit(1)
    }
    let folder = URL(fileURLWithPath: ProcessInfo.processInfo.environment["SHOTS"] ?? "/tmp")
    func end(_ words: String, _ code: Int32) -> Never {
      print(words)
      app.applicationWillTerminate(Notification(name: NSApplication.willTerminateNotification))
      exit(code)
    }
    @MainActor func shot(_ name: String) async throws {
      let image = try await app.web.takeSnapshot(configuration: nil)
      let bits = NSBitmapImageRep(data: image.tiffRepresentation!)!
      try bits.representation(using: .png, properties: [:])!
        .write(to: folder.appendingPathComponent("\(name).png"))
    }
    print("starting")
    Task { @MainActor in
      print("running")
      do {
        let start = Date()
        while app.web == nil || app.web.isHidden {
          if Date().timeIntervalSince(start) > 90 { end("FAILED: the page never opened", 1) }
          try await Task.sleep(nanoseconds: 100_000_000)
        }
        for (text, good) in [
          ("https://a.example/web/#join=x.y", true), ("http://10.0.0.5:3000/web/#seat=x.y", true),
          ("https://a.example", true), ("http://a.example", false),
          ("https://a.example/#other", false), ("hello", false),
        ] where (app.tableLink(text) != nil) != good {
          end("FAILED: the app takes the wrong links, such as \(text)", 1)
        }
        print("open after \(Date().timeIntervalSince(start)) s")
        // Without a title bar, a tiling window manager leaves its size alone.
        app.window.styleMask = .borderless
        app.window.setFrame(NSRect(x: 100, y: 80, width: 1440, height: 900), display: true)
        try await Task.sleep(nanoseconds: 1_000_000_000)
        print("visible: \(app.window.occlusionState.contains(.visible)), screen: \(NSScreen.main?.frame ?? .zero)")
        try await shot("start")
        print("first picture taken")
        for step in ["table", "game"] {
          let found = try await app.web.callAsyncJavaScript(
            steps, arguments: ["step": step], contentWorld: .page)
          print("\(step): \(found ?? "nothing")")
          // Panels fade in.
          try await Task.sleep(nanoseconds: 800_000_000)
          try await shot(step)
        }
        end("PASSED", 0)
      } catch {
        end("FAILED: \(error)", 1)
      }
    }
  }
#endif
