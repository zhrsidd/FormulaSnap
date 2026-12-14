use std::sync::Mutex;
use tauri::Manager;
use tauri_plugin_global_shortcut::ShortcutState;
mod appearance;
mod shortcuts;
use tauri::Emitter;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
#[tauri::command]
fn set_always_on_top(window: tauri::WebviewWindow, enabled: bool) {
    let _ = window.set_always_on_top(enabled);
}
// Bring the existing window forward, as the global shortcut does.
fn reveal(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        let _ = app.emit("formulasnap-opened", ());
    }
}

pub fn run() {
    let context = tauri::generate_context!();
    #[cfg(target_os = "macos")]
    let context = {
        // Keep AppKit's real close, minimize and zoom controls over full-size content.
        let mut context = context;
        let main = &mut context.config_mut().app.windows[0];
        main.decorations = true;
        main.title_bar_style = tauri::TitleBarStyle::Overlay;
        main.hidden_title = true;
        main.traffic_light_position = Some(tauri::utils::config::LogicalPosition { x: 20., y: 34. });
        context
    };
    let builder = tauri::Builder::default();
    // Must be the first plugin: a second launch on Windows shows this window and exits.
    #[cfg(target_os = "windows")]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        reveal(app)
    }));
    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, triggered_shortcut, event| {
                    let is_active = app
                        .try_state::<Mutex<shortcuts::ShortcutPreferences>>()
                        .is_some_and(|preferences| {
                            preferences
                                .try_lock()
                                .map(|prefs| prefs.active.as_ref() == Some(triggered_shortcut))
                                .unwrap_or(false)
                        });
                    if event.state() == ShortcutState::Pressed && is_active {
                        println!("GLOBAL SHORTCUT FIRED");
                        reveal(app);
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            set_always_on_top,
            appearance::set_window_material,
            shortcuts::get_shortcut,
            shortcuts::set_shortcut
        ])
        .setup(move |app| {
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())?;
            app.handle().plugin(tauri_plugin_process::init())?;
            app.manage(Mutex::new(shortcuts::initialize(app.handle())?));
            Ok(())
        })
        .run(context)
        .expect("error while running tauri application");
}
