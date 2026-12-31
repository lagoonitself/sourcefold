//! The library itself for the Sourcefold MCP server: `/api/agent/library/*`.
//!
//! Claude reads and changes the library through these routes, so everything goes through the same
//! `service` functions as the app's own buttons (the database and the Markdown files stay in line).
//! `agent::handle` has already checked the key and the missing `Origin` before calling [`handle`].
//!
//! Answers are `{ "data": … }`, or `{ "error": { "message", "code" } }` with a matching status.

use std::io::Cursor;

use serde::de::DeserializeOwned;
use serde::Deserialize;
use serde_json::{json, Value};
use tiny_http::{Method, Response};

use crate::db::Database;
use crate::models::{
    CardInput, CardPatch, Folder, HighlightInput, Item, ItemResearchPatch, OutlineSectionInput,
};
use crate::server::{error_response, json_response, parse_query_param, percent_decode, service_error_response};
use crate::service::{self, CapturePayload, ServiceError};

type Reply = Response<Cursor<Vec<u8>>>;
type Answer = Result<Value, ServiceError>;

/// Highest position a folder can be asked for: "at the end" without counting its siblings.
const LAST_POSITION: i32 = i32::MAX;

fn parse<T: DeserializeOwned>(body: &[u8]) -> Result<T, ServiceError> {
    serde_json::from_slice(body)
        .map_err(|e| ServiceError::bad_request(format!("The request body isn't valid: {}", e)))
}

fn folder_json(folder: &Folder) -> Value {
    json!({
        "id": folder.id,
        "parent_id": folder.parent_id,
        "name": folder.name,
        "position": folder.position,
        "archived": folder.archived_at.is_some(),
        "archived_at": folder.archived_at,
        "created_at": folder.created_at,
        "updated_at": folder.updated_at,
        "item_count": folder.item_count.unwrap_or(0),
    })
}

/// An item without its text, which can be long; `/items/:id/content` has it.
fn item_json(item: &Item) -> Value {
    let mut value = json!(item);
    if let Some(object) = value.as_object_mut() {
        object.remove("markdown");
        object.remove("storage_path");
        object.remove("has_text");
    }
    value
}

fn items_json(items: &[Item]) -> Value {
    Value::Array(items.iter().map(item_json).collect())
}

fn require_folder(db: &Database, id: &str) -> Result<Folder, ServiceError> {
    db.get_folder(id).map_err(|_| ServiceError::not_found("Group not found."))
}

fn require_item(db: &Database, id: &str) -> Result<Item, ServiceError> {
    db.get_item(id).map_err(|_| ServiceError::not_found("Item not found."))
}

/// A group sources can be put in: it exists and isn't a project.
fn require_group(db: &Database, id: &str) -> Result<Folder, ServiceError> {
    let folder = require_folder(db, id)?;
    if folder.parent_id.is_none() {
        return Err(ServiceError::bad_request(
            "Sources can't live directly in a project. Pick one of its groups.",
        ));
    }
    Ok(folder)
}

/// `null` clears a text field, text sets it.
fn text_or_null(value: &Value, field: &str) -> Result<Option<String>, ServiceError> {
    match value {
        Value::Null => Ok(None),
        Value::String(s) if s.trim().is_empty() => Ok(None),
        Value::String(s) => Ok(Some(s.clone())),
        _ => Err(ServiceError::bad_request(format!("{} must be text or null.", field))),
    }
}

fn required_text<'a>(value: &'a Value, field: &str) -> Result<&'a str, ServiceError> {
    value
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| ServiceError::bad_request(format!("{} can't be empty.", field)))
}

// -----------------------------------------------------------------------------
// Folders
// -----------------------------------------------------------------------------

fn create_folder(db: &Database, body: &[u8]) -> Answer {
    #[derive(Deserialize)]
    struct Body {
        name: String,
        #[serde(default)]
        parent_id: Option<String>,
    }
    let body: Body = parse(body)?;
    let name = body.name.trim();
    if name.is_empty() {
        return Err(ServiceError::bad_request("The name can't be empty."));
    }
    if let Some(parent) = body.parent_id.as_deref() {
        require_folder(db, parent)?;
    }
    service::create_folder(db, name, body.parent_id.as_deref()).map(|f| folder_json(&f))
}

fn update_folder(db: &Database, id: &str, body: &[u8]) -> Answer {
    let folder = require_folder(db, id)?;
    let patch: serde_json::Map<String, Value> = parse(body)?;

    if let Some(name) = patch.get("name") {
        service::rename_folder(db, id, required_text(name, "The name")?)?;
    }
    if patch.contains_key("parent_id") || patch.contains_key("position") {
        let parent = match patch.get("parent_id") {
            None => folder.parent_id.clone(),
            Some(value) => text_or_null(value, "parent_id")?,
        };
        let position = match patch.get("position") {
            Some(value) => value
                .as_i64()
                .and_then(|p| i32::try_from(p).ok())
                .filter(|p| *p >= 0)
                .ok_or_else(|| ServiceError::bad_request("position must be a whole number from 0."))?,
            None if parent == folder.parent_id => folder.position,
            None => LAST_POSITION,
        };
        place_folder(db, id, parent.as_deref(), position)?;
    }
    if let Some(archived) = patch.get("archived") {
        let archived = archived
            .as_bool()
            .ok_or_else(|| ServiceError::bad_request("archived must be true or false."))?;
        if folder.parent_id.is_some() {
            return Err(ServiceError::bad_request("Only projects can be archived."));
        }
        db.archive_project(id, archived)
            .map_err(|e| ServiceError::internal(format!("Database error: {}", e), "db_error"))?;
    }
    require_folder(db, id).map(|f| folder_json(&f))
}

/// Puts a folder at `position` among its siblings and numbers them again, so positions stay
/// distinct whatever was asked for.
fn place_folder(db: &Database, id: &str, parent: Option<&str>, position: i32) -> Result<(), ServiceError> {
    let mut siblings: Vec<Folder> = db
        .get_folders(true)
        .into_iter()
        .filter(|f| f.parent_id.as_deref() == parent && f.id != id)
        .collect();
    siblings.sort_by_key(|f| f.position);
    let at = (position as usize).min(siblings.len());
    service::move_folder(db, id, parent, at as i32)?;
    for (index, sibling) in siblings.iter().enumerate() {
        let wanted = if index < at { index } else { index + 1 } as i32;
        if sibling.position != wanted {
            db.move_folder(&sibling.id, parent, wanted)
                .map_err(|e| ServiceError::internal(format!("Database error: {}", e), "db_error"))?;
        }
    }
    Ok(())
}

// -----------------------------------------------------------------------------
// Items
// -----------------------------------------------------------------------------

fn list_items(db: &Database, query: &str) -> Answer {
    let param = |key: &str| parse_query_param(query, key).filter(|v| !v.trim().is_empty());
    if let Some(folder) = param("folder") {
        require_folder(db, &folder)?;
        return service::list_items(db, &folder).map(|i| items_json(&i));
    }
    if let Some(project) = param("project") {
        require_folder(db, &project)?;
        return service::list_project_items(db, &project).map(|i| items_json(&i));
    }
    if let Some(q) = param("q") {
        return db
            .search_item_titles(&q)
            .map(|i| items_json(&i))
            .map_err(|e| ServiceError::internal(format!("Database error: {}", e), "db_error"));
    }
    Err(ServiceError::bad_request("Give a folder, a project or a search text."))
}

fn update_item(db: &Database, id: &str, body: &[u8]) -> Answer {
    let item = require_item(db, id)?;
    let patch: serde_json::Map<String, Value> = parse(body)?;

    // Everything is checked before the first change, so a refused request changes nothing.
    let title = patch.get("title").map(|v| required_text(v, "The title")).transpose()?;
    let markdown = match patch.get("markdown") {
        None => None,
        Some(Value::String(s)) => Some(s.as_str()),
        Some(_) => return Err(ServiceError::bad_request("markdown must be text.")),
    };
    let note = patch.get("note").map(|v| text_or_null(v, "note")).transpose()?;
    let folder = patch.get("folder_id").map(|v| required_text(v, "folder_id")).transpose()?;
    if let Some(folder) = folder.filter(|f| *f != item.folder_id) {
        require_group(db, folder)?;
        if let Some(url) = &item.canonical_url {
            let check = db.check_url(url, folder);
            if check.exists {
                return Err(ServiceError::duplicate(
                    "That group already has this link.".to_string(),
                    check.item_id,
                    check.folder_id,
                    check.folder_name,
                ));
            }
        }
    }

    let research_fields = ["triage", "tags", "summary", "author", "author_type"];
    if research_fields.iter().any(|field| patch.contains_key(*field)) {
        let research: ItemResearchPatch = parse(body)?;
        service::update_item_research(db, id, research)?;
    }
    if let Some(folder) = folder {
        service::move_item(db, id, folder)?;
    }
    match markdown {
        Some(text) if item.kind == "note" => service::update_note(db, id, title, text)?,
        Some(text) => {
            service::update_item_body(db, id, text)?;
            if let Some(title) = title {
                service::rename_item(db, id, title)?;
            }
        }
        None => {
            if let Some(title) = title {
                service::rename_item(db, id, title)?;
            }
        }
    }
    if let Some(note) = note {
        service::update_item_note(db, id, note.as_deref())?;
    }
    require_item(db, id).map(|i| item_json(&i))
}

fn check_url(db: &Database, body: &[u8]) -> Answer {
    #[derive(Deserialize)]
    struct Body {
        url: String,
        folder_id: String,
    }
    let body: Body = parse(body)?;
    service::check_url(db, &body.url, &body.folder_id).map(|c| json!(c))
}

fn merge(db: &Database, keep_id: &str, body: &[u8]) -> Answer {
    #[derive(Deserialize)]
    struct Body {
        ids: Vec<String>,
    }
    let body: Body = parse(body)?;
    let result = service::merge_items(db, keep_id, &body.ids)?;
    Ok(json!({
        "item": item_json(&result.item),
        "moved_highlights": result.moved_highlights,
        "moved_cards": result.moved_cards,
    }))
}

fn create_note(db: &Database, body: &[u8]) -> Answer {
    #[derive(Deserialize)]
    struct Body {
        folder_id: String,
        title: String,
        #[serde(default)]
        markdown: String,
    }
    let body: Body = parse(body)?;
    require_group(db, &body.folder_id)?;
    service::create_note(db, &body.folder_id, &body.title, &body.markdown).map(|i| item_json(&i))
}

fn add_image(db: &Database, body: &[u8]) -> Answer {
    #[derive(Deserialize)]
    struct Body {
        folder_id: String,
        file_name: String,
        mime_type: String,
        data_base64: String,
        #[serde(default)]
        title: Option<String>,
    }
    let body: Body = parse(body)?;
    require_group(db, &body.folder_id)?;
    let bytes = service::decode_base64(&body.data_base64).map_err(ServiceError::bad_request)?;
    let item = service::save_image(db, &body.folder_id, &body.file_name, &body.mime_type, &bytes)?;
    if let Some(title) = body.title.as_deref().map(str::trim).filter(|t| !t.is_empty()) {
        service::rename_item(db, &item.id, title)?;
    }
    require_item(db, &item.id).map(|i| item_json(&i))
}

fn capture(db: &Database, body: &[u8]) -> Answer {
    #[derive(Deserialize)]
    struct Options {
        #[serde(default)]
        allow_duplicate: bool,
    }
    let payload: CapturePayload = parse(body)?;
    let options: Options = parse(body)?;
    require_group(db, payload.folder_id())?;
    service::save_capture(db, payload, options.allow_duplicate).map(|i| json!({ "item": item_json(&i) }))
}

fn grokipedia(db: &Database, body: &[u8]) -> Answer {
    #[derive(Deserialize)]
    struct Body {
        url: String,
        folder_id: String,
    }
    let body: Body = parse(body)?;
    require_group(db, &body.folder_id)?;
    service::save_grokipedia(db, &body.url, &body.folder_id, None)
        .map(|i| json!({ "item": item_json(&i) }))
}

// -----------------------------------------------------------------------------
// Highlights, cards and outline sections
// -----------------------------------------------------------------------------

/// The body with the id from the path, so the two can't disagree.
fn parse_with_id<T: DeserializeOwned>(id: &str, body: &[u8]) -> Result<T, ServiceError> {
    let mut value: serde_json::Map<String, Value> = parse(body)?;
    value.insert("id".to_string(), json!(id));
    serde_json::from_value(Value::Object(value))
        .map_err(|e| ServiceError::bad_request(format!("The request body isn't valid: {}", e)))
}

fn update_highlight(db: &Database, id: &str, body: &[u8]) -> Answer {
    let patch: serde_json::Map<String, Value> = parse(body)?;
    let note = text_or_null(patch.get("note").unwrap_or(&Value::Null), "note")?;
    service::update_highlight_note(db, id, note.as_deref()).map(|h| json!(h))
}

// -----------------------------------------------------------------------------
// Routing
// -----------------------------------------------------------------------------

fn deleted(result: Result<(), ServiceError>, id: &str) -> Answer {
    result.map(|_| json!({ "id": id }))
}

fn text_reply(text: String) -> Reply {
    let headers = vec![tiny_http::Header::from_bytes(
        &b"Content-Type"[..],
        &b"text/markdown; charset=utf-8"[..],
    )
    .unwrap()];
    let length = text.len();
    Response::new(tiny_http::StatusCode(200), headers, Cursor::new(text.into_bytes()), Some(length), None)
}

/// Answers one `/api/agent/library/<route>` request.
pub fn handle(db: &Database, method: &Method, route: &str, query: &str, body: &[u8]) -> Reply {
    let decoded: Vec<String> =
        route.split('/').filter(|s| !s.is_empty()).map(percent_decode).collect();
    let parts: Vec<&str> = decoded.iter().map(String::as_str).collect();
    let param = |key: &str| parse_query_param(query, key).filter(|v| !v.trim().is_empty());

    if let (Method::Get, ["items", id, "content"]) = (method, parts.as_slice()) {
        return match require_item(db, id) {
            Ok(item) => text_reply(item.markdown.unwrap_or_default()),
            Err(e) => service_error_response(e, None),
        };
    }

    let answer: Answer = match (method, parts.as_slice()) {
        (Method::Get, ["folders"]) => {
            Ok(Value::Array(db.get_folders(true).iter().map(folder_json).collect()))
        }
        (Method::Post, ["folders"]) => create_folder(db, body),
        (Method::Patch, ["folders", id]) => update_folder(db, id, body),
        (Method::Delete, ["folders", id]) => {
            require_folder(db, id).and_then(|_| deleted(service::delete_folder(db, id), id))
        }

        (Method::Get, ["items"]) => list_items(db, query),
        (Method::Post, ["items", "check"]) => check_url(db, body),
        (Method::Get, ["items", id]) => require_item(db, id).map(|i| item_json(&i)),
        (Method::Patch, ["items", id]) => update_item(db, id, body),
        (Method::Delete, ["items", id]) => {
            require_item(db, id).and_then(|_| deleted(service::delete_item(db, id), id))
        }
        (Method::Post, ["items", id, "merge"]) => merge(db, id, body),
        (Method::Post, ["notes"]) => create_note(db, body),
        (Method::Post, ["images"]) => add_image(db, body),
        (Method::Post, ["capture"]) => capture(db, body),
        (Method::Post, ["grokipedia"]) => grokipedia(db, body),

        (Method::Get, ["highlights"]) => {
            service::list_highlights(db, param("item").as_deref(), param("folder").as_deref())
                .map(|h| json!(h))
        }
        (Method::Get, ["highlights", id]) => db
            .get_highlight(id)
            .map(|h| json!(h))
            .map_err(|_| ServiceError::not_found("Highlight not found.")),
        (Method::Put, ["highlights", id]) => parse_with_id::<HighlightInput>(id, body)
            .and_then(|h| service::put_highlight(db, h))
            .map(|h| json!(h)),
        (Method::Patch, ["highlights", id]) => update_highlight(db, id, body),
        (Method::Delete, ["highlights", id]) => deleted(service::delete_highlight(db, id), id),

        (Method::Get, ["cards"]) => {
            service::list_cards(db, param("project").as_deref(), param("item").as_deref())
                .map(|c| json!(c))
        }
        (Method::Put, ["cards", id]) => parse_with_id::<CardInput>(id, body)
            .and_then(|c| service::put_card(db, c))
            .map(|c| json!(c)),
        (Method::Patch, ["cards", id]) => parse::<CardPatch>(body)
            .and_then(|p| service::update_card(db, id, p))
            .map(|c| json!(c)),
        (Method::Delete, ["cards", id]) => deleted(service::delete_card(db, id), id),

        (Method::Get, ["outline-sections"]) => match param("project") {
            Some(project) => service::list_outline_sections(db, &project).map(|s| json!(s)),
            None => Err(ServiceError::bad_request("Give a project.")),
        },
        (Method::Put, ["outline-sections", id]) => parse_with_id::<OutlineSectionInput>(id, body)
            .and_then(|s| service::put_outline_section(db, s))
            .map(|s| json!(s)),
        (Method::Delete, ["outline-sections", id]) => {
            deleted(service::delete_outline_section(db, id), id)
        }

        _ => return error_response(404, "Endpoint not found", "not_found", None),
    };

    match answer {
        Ok(data) => json_response(200, json!({ "data": data }), None),
        Err(e) => service_error_response(e, None),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;

    struct Library {
        db: Database,
        root: std::path::PathBuf,
    }

    impl Library {
        fn new() -> Self {
            let root = std::env::temp_dir().join(format!("sf_agent_library_{}", uuid::Uuid::new_v4()));
            let db = Database::open_in_memory().unwrap();
            db.set_setting("storage_dir", &root.to_string_lossy()).unwrap();
            Self { db, root }
        }

        fn send(&self, method: Method, target: &str, body: Value) -> (u16, Value) {
            let (route, query) = target.split_once('?').unwrap_or((target, ""));
            let body = if body.is_null() { Vec::new() } else { serde_json::to_vec(&body).unwrap() };
            let response = handle(&self.db, &method, route, query, &body);
            let status = response.status_code().0;
            let mut text = String::new();
            response.into_reader().read_to_string(&mut text).unwrap();
            let value = serde_json::from_str(&text).unwrap_or(Value::String(text));
            (status, value)
        }

        /// The `data` of a request that must succeed.
        fn ok(&self, method: Method, target: &str, body: Value) -> Value {
            let (status, value) = self.send(method, target, body);
            assert_eq!(status, 200, "{target}: {value}");
            value["data"].clone()
        }

        fn project_and_group(&self) -> (String, String) {
            let project = self.ok(Method::Post, "folders", json!({ "name": "Cars" }));
            let project = project["id"].as_str().unwrap().to_string();
            let group =
                self.ok(Method::Post, "folders", json!({ "name": "Turbo", "parent_id": project }));
            (project, group["id"].as_str().unwrap().to_string())
        }

        fn page(&self, group: &str, title: &str) -> String {
            let item = self.ok(
                Method::Post,
                "capture",
                json!({ "kind": "web", "folder_id": group, "allow_duplicate": true, "capture": {
                    "url": "https://example.com/turbo", "title": title,
                    "markdown": "A turbo spins.\n\nIt lags.",
                } }),
            );
            item["item"]["id"].as_str().unwrap().to_string()
        }
    }

    impl Drop for Library {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.root);
        }
    }

    #[test]
    fn folders_are_made_renamed_moved_and_archived() {
        let lib = Library::new();
        let (project, group) = lib.project_and_group();
        let other = lib.ok(Method::Post, "folders", json!({ "name": "Brakes", "parent_id": project }));
        let other = other["id"].as_str().unwrap();

        let moved = lib.ok(Method::Patch, &format!("folders/{other}"), json!({ "position": 0 }));
        assert_eq!(moved["position"], 0);
        let folders = lib.ok(Method::Get, "folders", Value::Null);
        let of = |id: &str| {
            folders.as_array().unwrap().iter().find(|f| f["id"] == id).unwrap().clone()
        };
        assert_eq!(of(&group)["position"], 1);

        let nested = lib.ok(Method::Patch, &format!("folders/{other}"), json!({ "parent_id": group }));
        assert_eq!(nested["parent_id"], group.as_str());

        lib.ok(Method::Patch, &format!("folders/{project}"), json!({ "archived": true }));
        let folders = lib.ok(Method::Get, "folders", Value::Null);
        let listed = folders.as_array().unwrap().iter().find(|f| f["id"] == project.as_str());
        assert_eq!(listed.unwrap()["archived"], true);

        assert_eq!(lib.send(Method::Patch, "folders/nope", json!({ "name": "x" })).0, 404);
        assert_eq!(lib.send(Method::Delete, "folders/nope", Value::Null).0, 404);
    }

    #[test]
    fn a_note_is_written_to_disk_read_back_and_edited() {
        let lib = Library::new();
        let (project, group) = lib.project_and_group();
        let note = lib.ok(
            Method::Post,
            "notes",
            json!({ "folder_id": group, "title": "Lag", "markdown": "First text." }),
        );
        assert!(note.get("markdown").is_none());
        let id = note["id"].as_str().unwrap();

        lib.ok(Method::Patch, &format!("items/{id}"), json!({ "title": "Turbo lag", "markdown": "New text." }));
        let (status, text) = lib.send(Method::Get, &format!("items/{id}/content"), Value::Null);
        assert_eq!(status, 200);
        assert!(text.as_str().unwrap().contains("New text."));
        assert!(lib.root.join("Cars").join("Turbo").join("Turbo lag.md").is_file());

        // Sources live in groups, never in a project.
        let refused =
            lib.send(Method::Post, "notes", json!({ "folder_id": project, "title": "x", "markdown": "" }));
        assert_eq!(refused.0, 400);
    }

    #[test]
    fn research_fields_and_the_note_can_be_set_and_cleared() {
        let lib = Library::new();
        let (_, group) = lib.project_and_group();
        let path = format!("items/{}", lib.page(&group, "Turbo"));

        let set = lib.ok(
            Method::Patch,
            &path,
            json!({ "triage": "keep", "tags": ["engines"], "author": "Ann", "note": "Read again" }),
        );
        assert_eq!((&set["triage"], &set["author"]), (&json!("keep"), &json!("Ann")));
        assert_eq!(set["note"], "Read again");

        let cleared = lib.ok(Method::Patch, &path, json!({ "triage": null, "author": null, "note": null }));
        assert!(cleared.get("triage").is_none_or(Value::is_null));
        assert!(cleared.get("author").is_none_or(Value::is_null));
        assert!(cleared["note"].is_null());
        assert_eq!(cleared["tags"], json!(["engines"]));
    }

    #[test]
    fn moving_a_link_into_a_group_that_has_it_is_refused_and_merging_works() {
        let lib = Library::new();
        let (project, group) = lib.project_and_group();
        let other = lib.ok(Method::Post, "folders", json!({ "name": "Other", "parent_id": project }));
        let other = other["id"].as_str().unwrap();
        let keep = lib.page(&group, "Turbo");
        let again = json!({ "kind": "web", "folder_id": other, "capture": {
            "url": "https://example.com/turbo", "title": "Turbo copy", "markdown": "x" } });
        assert_eq!(lib.send(Method::Post, "capture", again).0, 409);
        let copy = lib.page(other, "Turbo copy");

        let (status, body) =
            lib.send(Method::Patch, &format!("items/{copy}"), json!({ "folder_id": group }));
        assert_eq!(status, 409);
        assert_eq!(body["error"]["message"], "That group already has this link.");
        assert_eq!(body["error"]["item_id"], keep.as_str());

        lib.ok(Method::Post, &format!("items/{keep}/merge"), json!({ "ids": [copy] }));
        assert_eq!(lib.send(Method::Get, &format!("items/{copy}"), Value::Null).0, 404);
        assert_eq!(lib.ok(Method::Get, &format!("items?project={project}"), Value::Null).as_array().unwrap().len(), 1);
    }

    #[test]
    fn search_matches_titles_only_and_escapes_wildcards() {
        let lib = Library::new();
        let (_, group) = lib.project_and_group();
        lib.page(&group, "100% boost");
        let hits = |q: &str| {
            lib.ok(Method::Get, &format!("items?q={q}"), Value::Null).as_array().unwrap().len()
        };
        assert_eq!(hits("BOOST"), 1);
        assert_eq!(hits("spins"), 0);
        assert_eq!(hits("%25"), 1);
        assert_eq!(hits("_"), 0);
    }

    #[test]
    fn highlights_cards_and_sections_round_trip() {
        let lib = Library::new();
        let (project, group) = lib.project_and_group();
        let item = lib.page(&group, "Turbo");
        let id = || uuid::Uuid::new_v4().to_string();

        let (h, section, card) = (id(), id(), id());
        lib.ok(
            Method::Put,
            &format!("highlights/{h}"),
            json!({ "item_id": item, "kind": "text", "quote": "spins", "prefix": "", "suffix": "",
                    "start_offset": 8, "end_offset": 13 }),
        );
        lib.ok(Method::Patch, &format!("highlights/{h}"), json!({ "note": "fast" }));
        assert_eq!(lib.ok(Method::Get, &format!("highlights?item={item}"), Value::Null)[0]["note"], "fast");

        lib.ok(
            Method::Put,
            &format!("outline-sections/{section}"),
            json!({ "project_id": project, "title": "Intro", "position": 1.0 }),
        );
        lib.ok(
            Method::Put,
            &format!("cards/{card}"),
            json!({ "project_id": project, "kind": "quote", "item_id": item, "highlight_id": h,
                    "quote": "spins", "section_id": section, "position": 1.0 }),
        );
        let unplaced = lib.ok(Method::Patch, &format!("cards/{card}"), json!({ "section_id": null }));
        assert!(unplaced["section_id"].is_null());

        lib.ok(Method::Delete, &format!("cards/{card}"), Value::Null);
        lib.ok(Method::Delete, &format!("outline-sections/{section}"), Value::Null);
        lib.ok(Method::Delete, &format!("highlights/{h}"), Value::Null);
        assert_eq!(lib.ok(Method::Get, &format!("cards?project={project}"), Value::Null), json!([]));
    }
}
