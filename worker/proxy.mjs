const PREFIX = "/tools/EntaMemory";
const GITHUB_PAGES = "https://yuzora-yu.github.io/EntaMemory";

export default {
  async fetch(request) {
    const url = new URL(request.url);

    // EntaMemory のURL以外は既存サイトへそのまま流す
    if (
      url.pathname !== PREFIX &&
      !url.pathname.startsWith(PREFIX + "/")
    ) {
      return fetch(request);
    }

    if (url.pathname === "/tools/EntaMemory") {
      url.pathname = "/tools/EntaMemory/";
      return Response.redirect(url.toString(), 301);
    }   

    // 静的サイトなので GET / HEAD のみ許可
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method Not Allowed", {
        status: 405,
      });
    }

    // /tools/EntaMemory を取り除き、
    // GitHub Pages側の同じファイルへ変換する
    const suffix = url.pathname.slice(PREFIX.length);

    const upstream = new URL(
      GITHUB_PAGES + (suffix || "/")
    );

    // ?foo=bar などがあれば維持
    upstream.search = url.search;

    const upstreamRequest = new Request(upstream.toString(), {
      method: request.method,
      headers: request.headers,
      redirect: "follow",
    });

    return fetch(upstreamRequest);
  },
};