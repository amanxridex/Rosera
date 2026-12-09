use scraper::{Html, Selector};
use serde::Serialize;
use std::env;
use std::io::{self, Read};

#[derive(Serialize)]
struct LinkItem {
    text: String,
    href: String,
}

#[derive(Serialize)]
struct ExtractOutput {
    engine: &'static str,
    url: String,
    title: String,
    headings: Vec<String>,
    links: Vec<LinkItem>,
    readable_text: String,
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let mut url = String::from("stdin");
    let html = if args.len() > 1 && args[1].starts_with("http") {
        url = args[1].clone();
        reqwest::blocking::get(&url)
            .and_then(|r| r.text())
            .unwrap_or_default()
    } else {
        let mut buf = String::new();
        let _ = io::stdin().read_to_string(&mut buf);
        buf
    };

    let doc = Html::parse_document(&html);
    let title = Selector::parse("title")
        .ok()
        .and_then(|s| doc.select(&s).next())
        .map(|el| el.text().collect::<Vec<_>>().join(" ").trim().to_string())
        .unwrap_or_default();

    let headings = Selector::parse("h1, h2, h3")
        .map(|sel| {
            doc.select(&sel)
                .map(|el| el.text().collect::<Vec<_>>().join(" ").trim().to_string())
                .filter(|t| !t.is_empty())
                .take(40)
                .collect()
        })
        .unwrap_or_default();

    let links = Selector::parse("a[href]")
        .map(|sel| {
            doc.select(&sel)
                .filter_map(|el| {
                    let href = el.value().attr("href")?.to_string();
                    let text = el.text().collect::<Vec<_>>().join(" ").trim().to_string();
                    Some(LinkItem { text, href })
                })
                .take(60)
                .collect()
        })
        .unwrap_or_default();

    let readable_text = Selector::parse("body")
        .ok()
        .and_then(|s| doc.select(&s).next())
        .map(|b| {
            b.text()
                .map(|t| t.trim())
                .filter(|t| !t.is_empty())
                .collect::<Vec<_>>()
                .join("\n")
        })
        .unwrap_or_default();

    let out = ExtractOutput {
        engine: "rosera-rust-extractor",
        url,
        title,
        headings,
        links,
        readable_text: readable_text.chars().take(8000).collect(),
    };

    println!("{}", serde_json::to_string_pretty(&out).unwrap_or_default());
}
