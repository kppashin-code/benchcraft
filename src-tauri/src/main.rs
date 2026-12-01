// Benchcraft on the desktop: starts the bundled server on this computer and shows it in a window.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};

struct Server(Mutex<Option<Child>>);

fn free_port() -> u16 {
    TcpListener::bind("127.0.0.1:0")
        .and_then(|l| l.local_addr())
        .map(|a| a.port())
        .unwrap_or(18587)
}

fn server_command(app: &tauri::AppHandle) -> Command {
    // BENCHCRAFT_SERVER points at another server for development, e.g. "python desktop/server.py".
    if let Ok(cmd) = std::env::var("BENCHCRAFT_SERVER") {
        let mut parts = cmd.split_whitespace();
        let mut c = Command::new(parts.next().unwrap_or("python3"));
        c.args(parts);
        return c;
    }
    let exe = if cfg!(windows) {
        "benchcraft-server.exe"
    } else {
        "benchcraft-server"
    };
    let path: PathBuf = app
        .path()
        .resource_dir()
        .expect("no resource folder")
        .join("server")
        .join(exe);
    Command::new(path)
}

fn main() {
    tauri::Builder::default()
        // Opening Benchcraft again brings the open window forward instead of starting a second copy.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .setup(|app| {
            let handle = app.handle().clone();
            let home = handle.path().app_data_dir()?;
            std::fs::create_dir_all(&home)?;
            let port = free_port();

            let mut cmd = server_command(&handle);
            cmd.env("BENCHCRAFT_DESKTOP", "1").arg("--port").arg(port.to_string()).arg("--home").arg(&home);
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                cmd.creation_flags(0x0800_0000); // no console window
            }
            let child = cmd.spawn().map_err(|e| format!("could not start the Benchcraft server: {e}"))?;
            app.manage(Server(Mutex::new(Some(child))));

            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Benchcraft")
                .inner_size(1360.0, 880.0)
                .min_inner_size(900.0, 600.0)
                .build()?;

            std::thread::spawn(move || {
                let addr = format!("127.0.0.1:{port}");
                let start = Instant::now();
                while start.elapsed() < Duration::from_secs(90) {
                    if TcpStream::connect(&addr).is_ok() {
                        if let Ok(url) = format!("http://{addr}/").parse() {
                            let _ = window.navigate(url);
                        }
                        return;
                    }
                    std::thread::sleep(Duration::from_millis(150));
                }
                let _ = window.eval("document.getElementById('m').textContent = 'Benchcraft could not start. Quit and open it again.'");
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Benchcraft")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                if let Some(state) = app.try_state::<Server>() {
                    if let Some(mut child) = state.0.lock().unwrap().take() {
                        let _ = child.kill();
                    }
                }
            }
        });
}
