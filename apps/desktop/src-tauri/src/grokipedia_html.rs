//! A Grokipedia page as Markdown. Follows the same rules as the shared converter the extension and
//! the MCP server use (`packages/core/src/grokipedia`): the page's own controls (the listen player
//! with its voices, copy and edit links, the contents list) are left out, and each `[1]` becomes
//! `[^1]` with its source at the end.

use crate::service::GrokReference;
use regex::Regex;
use scraper::{ElementRef, Selector};
use std::sync::LazyLock;

const SITE: &str = "https://grokipedia.com";

static CITATION_HREF_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"#ref-(\d+)").expect("invalid CITATION_HREF_RE regex"));
static NUMBER_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\d+").expect("invalid NUMBER_RE regex"));
static CONTROL_TEXT_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)^(?:suggest\s+edit|edit\s+history|copy\s+link|copy)$")
        .expect("invalid CONTROL_TEXT_RE regex")
});
static BLANK_LINES_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\n[ \t]*\n(?:[ \t]*\n)+").expect("invalid BLANK_LINES_RE regex"));
static LINK_SELECTOR: LazyLock<Selector> = LazyLock::new(|| Selector::parse("a").expect("a"));
static ITEM_SELECTOR: LazyLock<Selector> = LazyLock::new(|| Selector::parse("li").expect("li"));
static ROW_SELECTOR: LazyLock<Selector> = LazyLock::new(|| Selector::parse("tr").expect("tr"));
static TEX_SELECTOR: LazyLock<Selector> = LazyLock::new(|| {
    Selector::parse(r#"annotation[encoding="application/x-tex"]"#).expect("annotation")
});
static REFERENCES_SELECTOR: LazyLock<Selector> = LazyLock::new(|| {
    Selector::parse("#references, .references, [aria-labelledby='references-title']")
        .expect("references")
});

fn has_class(el: &ElementRef, class: &str) -> bool {
    el.value().classes().any(|c| c == class)
}

fn collapsed_text(el: &ElementRef) -> String {
    el.text().collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ")
}

fn is_references(el: &ElementRef) -> bool {
    el.value().id() == Some("references")
        || has_class(el, "references")
        || el.value().attr("aria-labelledby") == Some("references-title")
}

/// Parts of the page that are not the article.
fn is_page_control(el: &ElementRef) -> bool {
    let name = el.value().name();
    if matches!(
        name,
        "h1" | "header" | "nav" | "button" | "svg" | "img" | "picture" | "video" | "audio" | "script" | "style"
            | "noscript"
    ) {
        return true;
    }
    let id = el.value().id().unwrap_or("");
    if id == "toc" || id.starts_with("tts-") || is_references(el) {
        return true;
    }
    if matches!(name, "h2" | "h3")
        && (id.to_lowercase().contains("references") || collapsed_text(el) == "References")
    {
        return true;
    }
    if ["toc", "heading-copy-link", "heading-listen", "swap-btn", "fact-checked-date"]
        .iter()
        .any(|class| has_class(el, class))
    {
        return true;
    }
    if has_class(el, "type-hint") && collapsed_text(el).contains("Fact-checked by Grok") {
        return true;
    }
    matches!(name, "a" | "span") && CONTROL_TEXT_RE.is_match(&collapsed_text(el))
}

fn is_block(el: &ElementRef) -> bool {
    match el.value().name() {
        "p" | "div" | "section" | "article" | "main" | "figure" | "figcaption" | "dl" | "dt" | "dd" => true,
        "span" => has_class(el, "block") || el.value().attr("data-tts-block").is_some(),
        _ => false,
    }
}

/// Text with the page's line breaks and indentation as single spaces.
fn push_text(out: &mut String, text: &str) {
    for ch in text.chars() {
        if ch.is_whitespace() && ch != '\u{a0}' {
            if !out.is_empty() && !out.ends_with([' ', '\n']) {
                out.push(' ');
            }
        } else {
            out.push(ch);
        }
    }
}

fn push_block(out: &mut String, block: &str) {
    let block = block.trim();
    if block.is_empty() {
        return;
    }
    out.truncate(out.trim_end().len());
    if !out.is_empty() {
        out.push_str("\n\n");
    }
    out.push_str(block);
    out.push_str("\n\n");
}

/// `marker` around the text, with the spaces inside it moved outside (`** x**` is not bold).
fn push_marked(out: &mut String, inner: &str, marker: &str) {
    let trimmed = inner.trim();
    if trimmed.is_empty() {
        push_text(out, inner);
        return;
    }
    if inner.starts_with(char::is_whitespace) {
        push_text(out, " ");
    }
    out.push_str(marker);
    out.push_str(trimmed);
    out.push_str(marker);
    if inner.ends_with(char::is_whitespace) {
        out.push(' ');
    }
}

fn absolute(href: &str) -> String {
    if href.starts_with("http://") || href.starts_with("https://") {
        return href.to_string();
    }
    reqwest::Url::parse(SITE)
        .and_then(|base| base.join(href))
        .map(|url| url.to_string())
        .unwrap_or_else(|_| href.to_string())
}

fn push_link(out: &mut String, el: ElementRef) {
    let href = el.value().attr("href").unwrap_or("").trim();
    if let Some(found) = CITATION_HREF_RE.captures(href) {
        out.push_str(&format!("[^{}]", &found[1]));
        return;
    }
    let mut inner = String::new();
    convert_children(el, &mut inner);
    let label = inner.trim();
    if label.is_empty() || href.is_empty() || href.starts_with('#') {
        push_text(out, &inner);
        return;
    }
    let url = absolute(href);
    if url.contains(['(', ')', ' ']) {
        out.push_str(&format!("[{label}](<{url}>)"));
    } else {
        out.push_str(&format!("[{label}]({url})"));
    }
}

fn list(el: ElementRef, ordered: bool) -> String {
    let mut lines: Vec<String> = Vec::new();
    let items = el.children().filter_map(ElementRef::wrap).filter(|li| li.value().name() == "li");
    for (i, li) in items.enumerate() {
        let marker = if ordered { format!("{}. ", i + 1) } else { "- ".to_string() };
        let indent = " ".repeat(marker.len());
        // A list inside the item follows its text directly; a blank line would make it loose.
        let text = convert(li).replace("\n\n", "\n");
        if !text.is_empty() {
            lines.push(format!("{marker}{}", text.replace('\n', &format!("\n{indent}"))));
        }
    }
    lines.join("\n")
}

fn table(el: ElementRef) -> String {
    let rows: Vec<Vec<String>> = el
        .select(&ROW_SELECTOR)
        .map(|row| {
            row.children()
                .filter_map(ElementRef::wrap)
                .filter(|cell| matches!(cell.value().name(), "th" | "td"))
                .map(|cell| convert(cell).split_whitespace().collect::<Vec<_>>().join(" ").replace('|', "\\|"))
                .collect()
        })
        .filter(|cells: &Vec<String>| !cells.is_empty())
        .collect();
    let width = rows.iter().map(Vec::len).max().unwrap_or(0);
    let line = |cells: &[String]| {
        let padded = (0..width).map(|i| cells.get(i).map(String::as_str).unwrap_or(""));
        format!("| {} |", padded.collect::<Vec<_>>().join(" | "))
    };
    let Some((head, body)) = rows.split_first() else { return String::new() };
    let mut lines = vec![line(head), format!("|{}", " --- |".repeat(width))];
    lines.extend(body.iter().map(|cells| line(cells)));
    lines.join("\n")
}

/// A formula: the page holds it as rendered text, MathML and LaTeX; only the LaTeX is kept.
fn formula(el: ElementRef) -> Option<(String, bool)> {
    let is_math =
        el.value().name() == "math" || has_class(&el, "katex") || has_class(&el, "katex-display");
    if !is_math {
        return None;
    }
    let tex = el.select(&TEX_SELECTOR).next().map(|a| a.text().collect::<String>())?;
    let display = has_class(&el, "katex-display") || el.value().attr("display") == Some("block");
    Some((tex.trim().to_string(), display))
}

fn convert_element(el: ElementRef, out: &mut String) {
    if is_page_control(&el) {
        return;
    }
    if let Some((tex, display)) = formula(el) {
        if display {
            push_block(out, &format!("$$\n{tex}\n$$"));
        } else {
            out.push_str(&format!("${tex}$"));
        }
        return;
    }
    match el.value().name() {
        "h2" => push_block(out, &heading("##", el)),
        "h3" => push_block(out, &heading("###", el)),
        "h4" => push_block(out, &heading("####", el)),
        "h5" => push_block(out, &heading("#####", el)),
        "h6" => push_block(out, &heading("######", el)),
        "ul" => push_block(out, &list(el, false)),
        "ol" => push_block(out, &list(el, true)),
        "table" => push_block(out, &table(el)),
        "hr" => push_block(out, "---"),
        "pre" => {
            let code = el.text().collect::<String>();
            push_block(out, &format!("```\n{}\n```", code.trim_matches('\n')));
        }
        "blockquote" => {
            let quoted: Vec<String> =
                convert(el).lines().map(|l| format!("> {l}").trim_end().to_string()).collect();
            push_block(out, &quoted.join("\n"));
        }
        "br" => {
            out.truncate(out.trim_end_matches(' ').len());
            out.push('\n');
        }
        "strong" | "b" => push_marked(out, &inline(el), "**"),
        "em" | "i" => push_marked(out, &inline(el), "*"),
        "code" => push_marked(out, &el.text().collect::<String>(), "`"),
        "a" => push_link(out, el),
        "sup" => {
            let citations: Vec<String> = el
                .select(&LINK_SELECTOR)
                .filter_map(|a| CITATION_HREF_RE.captures(a.value().attr("href")?).map(|c| format!("[^{}]", &c[1])))
                .collect();
            if citations.is_empty() {
                convert_children(el, out);
            } else {
                out.push_str(&citations.concat());
            }
        }
        _ if is_block(&el) => push_block(out, &convert(el)),
        _ => convert_children(el, out),
    }
}

fn heading(marks: &str, el: ElementRef) -> String {
    let text = convert(el).split_whitespace().collect::<Vec<_>>().join(" ");
    if text.is_empty() {
        text
    } else {
        format!("{marks} {text}")
    }
}

fn convert_children(node: ElementRef, out: &mut String) {
    for child in node.children() {
        if let Some(text) = child.value().as_text() {
            push_text(out, text);
        } else if let Some(el) = ElementRef::wrap(child) {
            convert_element(el, out);
        }
    }
}

/// The element's text with its outer spaces, which belong around bold and italic marks.
fn inline(el: ElementRef) -> String {
    let mut out = String::new();
    convert_children(el, &mut out);
    let text = el.text().collect::<String>();
    if text.starts_with(char::is_whitespace) && !out.starts_with(' ') {
        out.insert(0, ' ');
    }
    out
}

/// The article part of the page as Markdown, without its title and references.
pub fn convert(node: ElementRef) -> String {
    let mut out = String::new();
    convert_children(node, &mut out);
    BLANK_LINES_RE.replace_all(out.trim(), "\n\n").into_owned()
}

/// The sources under the article: the number, title and address of each.
pub fn references(article: ElementRef) -> Vec<GrokReference> {
    let mut found: Vec<GrokReference> = Vec::new();
    let Some(section) = article.select(&REFERENCES_SELECTOR).next() else { return found };
    for li in section.select(&ITEM_SELECTOR) {
        let links: Vec<ElementRef> = li.select(&LINK_SELECTOR).collect();
        // The first link of a row goes back to the text; it holds the number.
        let back = links.iter().find(|a| a.value().attr("data-backref").is_some() || has_class(a, "ref-num"));
        let number = back
            .and_then(|a| a.value().attr("data-backref"))
            .or_else(|| li.value().id())
            .and_then(|text| NUMBER_RE.find(text))
            .and_then(|n| n.as_str().parse::<usize>().ok())
            .unwrap_or_else(|| found.last().map_or(1, |r| r.number + 1));
        let source = links.iter().find(|a| has_class(a, "ref-link")).or_else(|| {
            links.iter().find(|a| {
                let href = a.value().attr("href").unwrap_or("").trim();
                !href.is_empty() && !href.starts_with('#')
            })
        });
        let Some(source) = source else { continue };
        let url = absolute(source.value().attr("href").unwrap_or("").trim());
        let domain = reqwest::Url::parse(&url)
            .ok()
            .and_then(|u| u.host_str().map(|h| h.strip_prefix("www.").unwrap_or(h).to_string()))
            .unwrap_or_default();
        found.push(GrokReference { number, title: collapsed_text(source), url, domain });
    }
    found.sort_by_key(|r| r.number);
    found
}

#[cfg(test)]
mod tests {
    use crate::service::{build_grokipedia_markdown, parse_grokipedia_html};
    use std::path::Path;

    fn fixture(name: &str) -> String {
        let path = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../packages/core/test/fixtures")
            .join(name);
        std::fs::read_to_string(path).unwrap()
    }

    #[test]
    fn a_real_page_keeps_the_article_and_its_sources_only() {
        let html = fixture("grokipedia-impact-of-ai.html");
        let article = parse_grokipedia_html(&html, "https://grokipedia.com/page/AI").unwrap();
        let body = &article.body_markdown;
        assert!(body.starts_with("The impact of artificial intelligence"), "{}", &body[..80]);
        let lines: Vec<&str> = body.lines().map(str::trim).collect();
        for control in ["Ara", "Eve", "Leo", "Sal", "Listen", "Copy link", "Suggest Edit"] {
            assert!(!lines.contains(&control), "{control} is still in the text");
        }
        assert!(!body.contains("Fact-checked by Grok"));
        assert!(!body.contains("\n\n\n"));

        assert!(article.references.len() > 100);
        let first = &article.references[0];
        assert_eq!(first.number, 1);
        assert_eq!(first.domain, "pewresearch.org");
        assert!(article.references.iter().all(|r| r.url.starts_with("http") && !r.url.contains("#ref-")));
        assert!(build_grokipedia_markdown(&article)
            .contains("[^1]: [Artificial Intelligence and the Future of Humans"));
    }

    #[test]
    fn tables_and_nested_lists_keep_their_shape() {
        let html = r##"<article><header><h1>T</h1></header>
            <div class="block">Intro <strong> bold </strong>text<sup><a href="#ref-2">[2]</a></sup>.</div>
            <ul><li>One<ul><li>Inner</li></ul></li><li>Two</li></ul>
            <table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>x|y</td></tr></tbody></table>
            <p>See <a href="/page/Other">other</a> and <a href="#part">below</a>.</p></article>"##;
        let article = parse_grokipedia_html(html, "https://grokipedia.com/page/T").unwrap();
        assert_eq!(
            article.body_markdown,
            "Intro **bold** text[^2].\n\n- One\n  - Inner\n- Two\n\n| A | B |\n| --- | --- |\n| 1 | x\\|y |\n\nSee [other](https://grokipedia.com/page/Other) and below."
        );
    }
}
