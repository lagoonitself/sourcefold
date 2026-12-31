//! Web images in a saved post's Markdown, and the file names they get in a project file
//! (`project_file.rs`).

use std::collections::HashSet;

const IMAGE_EXTENSIONS: [&str; 8] = ["jpg", "jpeg", "png", "gif", "webp", "avif", "svg", "mp4"];

fn image_link_regex() -> &'static regex::Regex {
    static RE: std::sync::OnceLock<regex::Regex> = std::sync::OnceLock::new();
    RE.get_or_init(|| regex::Regex::new(r"!\[(?:[^\]\\]|\\.)*\]\((https?://[^\s)]+)\)").unwrap())
}

/// The web image links in a Markdown body, each once, in order.
pub fn image_urls(markdown: &str) -> Vec<String> {
    let mut seen = HashSet::new();
    image_link_regex()
        .captures_iter(markdown)
        .map(|c| c[1].to_string())
        .filter(|u| seen.insert(u.clone()))
        .collect()
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(b) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(b);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn last_segment(path: &str) -> String {
    path.split('/')
        .rfind(|s| !s.is_empty())
        .map(percent_decode)
        .unwrap_or_default()
}

// Substack's CDN wraps the original: /image/fetch/<options>/https%3A%2F%2F…/name.jpeg
fn original_name(url: &str) -> String {
    let Ok(parsed) = reqwest::Url::parse(url) else { return String::new() };
    let segment = last_segment(parsed.path());
    if segment.starts_with("https://") || segment.starts_with("http://") {
        if let Ok(inner) = reqwest::Url::parse(&segment) {
            return last_segment(inner.path());
        }
    }
    segment
}

/// File names for a post's images, the same as `postImageFileNames` in packages/core.
pub fn image_file_names(urls: &[String]) -> Vec<String> {
    let mut used: HashSet<String> = HashSet::new();
    urls.iter()
        .enumerate()
        .map(|(index, url)| {
            let name = original_name(url);
            let (stem, ext) = match name.rfind('.') {
                Some(dot) if dot > 0 => (&name[..dot], name[dot + 1..].to_ascii_lowercase()),
                _ => (name.as_str(), String::new()),
            };
            let known = IMAGE_EXTENSIONS.contains(&ext.as_str());
            let mut base = crate::service::safe_name(if known { stem } else { &name });
            if name.is_empty() || base == "Untitled" {
                base = format!("image-{}", index + 1);
            }
            let extension = if known { ext } else { "jpg".to_string() };
            let mut candidate = format!("{}.{}", base, extension);
            let mut n = 2;
            while used.contains(&candidate.to_lowercase()) {
                candidate = format!("{} ({}).{}", base, n, extension);
                n += 1;
            }
            used.insert(candidate.to_lowercase());
            candidate
        })
        .collect()
}

pub(crate) fn link_part(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '%' => out.push_str("%25"),
            ' ' => out.push_str("%20"),
            '(' => out.push_str("%28"),
            ')' => out.push_str("%29"),
            '#' => out.push_str("%23"),
            '?' => out.push_str("%3F"),
            '<' => out.push_str("%3C"),
            '>' => out.push_str("%3E"),
            _ => out.push(c),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn image_urls_finds_web_images_once_in_order() {
        let md = "![Chart \\[GDP\\]](https://cdn.example/a.png)\n\n[page](https://example.com/p)\n\n![](https://cdn.example/b.jpeg)\n\n![x](https://cdn.example/a.png)\n\n![l](Title_files/c.png)";
        assert_eq!(image_urls(md), vec!["https://cdn.example/a.png", "https://cdn.example/b.jpeg"]);
    }

    #[test]
    fn image_file_names_match_the_web_app() {
        let urls: Vec<String> = [
            "https://substack-post-media.s3.amazonaws.com/public/images/9a0a_1630x1630.jpeg",
            "https://substackcdn.com/image/fetch/w_1456,c_limit/https%3A%2F%2Fsubstack-post-media.s3.amazonaws.com%2Fpublic%2Fimages%2Fd46a_1320x450.png",
            "https://a.example/x/chart.PNG",
            "https://b.example/y/chart.png",
            "https://c.example/",
            "https://d.example/photo?id=1",
            "https://pbs.twimg.com/media/AAA111.jpg?name=orig",
            "https://video.twimg.com/tweet_video/CCC333.mp4",
        ]
        .iter()
        .map(|s| s.to_string())
        .collect();
        assert_eq!(
            image_file_names(&urls),
            vec![
                "9a0a_1630x1630.jpeg",
                "d46a_1320x450.png",
                "chart.png",
                "chart (2).png",
                "image-5.jpg",
                "photo.jpg",
                "AAA111.jpg",
                "CCC333.mp4"
            ]
        );
    }
}
