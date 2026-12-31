#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::env;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use sourcefold_desktop::{agent, commands, db::Database, native_host, native_installer, search, server};

/// How often the app looks for saves made by the native messaging process.
const WATCH_EVERY: Duration = Duration::from_secs(1);

/// The browser extension saves through its own process (`--native-messaging`), which writes to the
/// same database. SQLite's `data_version` changes only when another connection wrote, so the
/// window reloads right after such a save and never for the app's own changes.
fn watch_other_writers(db: Database, app: tauri::AppHandle) {
    use tauri::Emitter;
    std::thread::spawn(move || {
        let mut seen = db.data_version().ok();
        loop {
            std::thread::sleep(WATCH_EVERY);
            let now = db.data_version().ok();
            if now.is_some() && now != seen {
                seen = now;
                let _ = app.emit("data-changed", ());
                search::notify();
            }
        }
    });
}

fn main() {
    let args: Vec<String> = env::args().collect();

    // Check if launched as Chrome Native Messaging Host
    // Chrome launches with: <path_to_host> <chrome-extension://[extension-id]/>
    // Or our explicit flag --native-messaging
    let is_native_messaging = args.iter().any(|arg| {
        arg == "--native-messaging"
            || arg.starts_with("chrome-extension://")
            || arg.ends_with(".json")
    });

    if is_native_messaging {
        let db = match Database::new() {
            Ok(db) => db,
            Err(e) => {
                eprintln!("Failed to init DB for native host: {}", e);
                std::process::exit(1);
            }
        };

        let db_arc = Arc::new(Mutex::new(db));
        if let Err(e) = native_host::run_native_messaging_host(db_arc) {
            eprintln!("Native host exited with error: {}", e);
            std::process::exit(1);
        }
        return;
    }

    if args.iter().any(|arg| arg == "--install-native") {
        let ids: Vec<String> = std::env::var("SOURCEFOLD_EXTENSION_IDS")
            .unwrap_or_default()
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(String::from)
            .collect();
        match native_installer::install_native_host(&ids) {
            Ok(msg) => println!("{}", msg),
            Err(e) => eprintln!("Failed to install native host: {}", e),
        }
        return;
    }

    // Initialize Database
    let db = match Database::new() {
        Ok(db) => db,
        Err(e) => {
            eprintln!("Failed to initialize database: {}", e);
            std::process::exit(1);
        }
    };

    // Tell the browsers on this computer how to reach the app, on every start, so the extension
    // finds it after a move or an update. SOURCEFOLD_EXTENSION_IDS adds Chrome IDs for development.
    let startup_ids: Vec<String> = std::env::var("SOURCEFOLD_EXTENSION_IDS")
        .unwrap_or_default()
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(String::from)
        .collect();
    if let Err(e) = native_installer::install_native_host(&startup_ids) {
        eprintln!("Couldn't register with the browsers: {}", e);
    }

    // Spawn background HTTP server for local extension fallback (127.0.0.1:23456)
    let server_db = Arc::new(Mutex::new(db.clone()));

    let search_db = db.clone();
    let watched_db = db.clone();

    // This run's key for the Sourcefold MCP server. It is written to agent.json by the local server
    // once the port is bound. App process only: the native-messaging branch above has returned.
    agent::init();

    // Build and run Tauri application
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(db)
        .setup(move |_app| {
            let handle = _app.handle().clone();
            watch_other_writers(watched_db, handle.clone());
            server::start_local_server(server_db, server::DEFAULT_PORT, Some(handle));
            // The search indexer lives in the app process only, never in the native-host one.
            search::start(search_db);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_folders,
            commands::get_projects,
            commands::create_folder,
            commands::rename_folder,
            commands::move_folder,
            commands::delete_folder,
            commands::archive_project,
            commands::get_items,
            commands::get_item,
            commands::check_url,
            commands::save_grokipedia,
            commands::capture,
            commands::add_x_post,
            commands::rename_item,
            commands::move_item,
            commands::delete_item,
            commands::update_item_note,
            commands::update_item_body,
            commands::create_note,
            commands::add_image,
            commands::open_item_file,
            commands::update_note,
            commands::search_items,
            commands::search_titles,
            commands::get_settings,
            commands::update_settings,
            commands::install_native_host,
            commands::get_native_host_status,
            commands::substack_fetch,
            commands::get_substack_cookie,
            commands::set_substack_cookie,
            commands::clear_substack_cookie,
            commands::web_fetch,
            commands::open_storage_folder,
            commands::list_highlights,
            commands::put_highlight,
            commands::update_highlight_note,
            commands::delete_highlight,
            commands::list_project_items,
            commands::update_item_research,
            commands::merge_items,
            commands::list_cards,
            commands::put_card,
            commands::update_card,
            commands::delete_card,
            commands::list_outline_sections,
            commands::put_outline_section,
            commands::delete_outline_section,
            commands::search_query,
            commands::search_status,
            commands::search_reindex_now,
            commands::search_set_paused,
            commands::search_delete_index,
            commands::search_embed_jobs,
            commands::search_put_vectors,
            commands::search_delete_vectors,
            commands::project_file_export,
            commands::project_file_inspect,
            commands::project_file_import,
            commands::project_file_cancel,
            commands::list_shelf,
            commands::add_shelf_links,
            commands::update_shelf_link,
            commands::delete_shelf_link,
            commands::open_shelf_link,
            commands::list_tldrs,
            commands::put_tldr,
            commands::delete_tldr,
            commands::ai_status,
            commands::ai_set_provider,
            commands::ai_set_model,
            commands::ai_set_api_key,
            commands::ai_clear_api_key,
            commands::ai_list_models,
            commands::ai_complete,
            commands::chatgpt_sign_in,
            commands::chatgpt_cancel_sign_in,
            commands::chatgpt_sign_out,
        ])
        .run(tauri::generate_context!())
        .expect("error while running sourcefold desktop application");
}
