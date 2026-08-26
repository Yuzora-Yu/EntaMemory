# エンタメモリー（EntaMemory）

小説も、映画も、アニメも！エンタメぜーんぶ記録しよう。

映画・小説・アニメを見た／読んだ日に、最低限の情報だけを残して振り返るためのブラウザアプリです。

## MVP機能

- スマートフォン前提の4画面UI
  - 記録する（初期表示）
  - カレンダー
  - 記録一覧
  - 設定
- 起動時は「記録する」画面を表示し、日付は当日を自動入力
- カレンダーは7列×6週を画面幅内に固定
- カレンダーの日付を二度タップ、または「＋ 記録」で新規作成
- 記録項目
  - 日付
  - ジャンル（小説／映画／アニメ）
  - タイトル
  - 作者（小説のみ）
  - 評価（0〜5、0.5刻み）
  - 一言感想
- カレンダー／一覧から既存記録を開いて編集・削除
- 記録一覧
  - ジャンル切替
  - 詳細検索エリアは初期状態では非表示。「詳細検索」ボタンで開閉
  - 作者（小説のみ）／年／月フィルタ
  - 日付／評価の昇順・降順
  - タイトル・作者・一言感想のキーワード検索
- 画面カラー：黄色／青／黒
- IndexedDBへローカル保存
- JSONバックアップ作成／読み込み（追加・更新／置き換え）

## 構成

ビルド不要の静的サイトです。

```text
.
├── index.html
├── styles.css
├── app.js
├── icon.svg
├── .nojekyll
├── .gitignore
├── package.json
└── README.md
```

相対パスだけを使っているため、GitHub Pagesの `https://USER.github.io/EntaMemory/` のようなサブパスでも動作します。

## ローカル確認

`file://` 直開きではなくHTTPサーバー経由で確認してください。

```bash
npm run serve
```

または：

```bash
python3 -m http.server 8000
```

`http://localhost:8000/` を開きます。

構文チェック：

```bash
npm run check
```

## GitHub Pagesで公開

1. GitHubで **EntaMemory** リポジトリを作成し、このフォルダの中身をリポジトリのルートへpushします。
2. GitHubのリポジトリで **Settings → Pages** を開きます。
3. Sourceを **Deploy from a branch** にし、`main` ブランチの `/ (root)` を指定します。
4. 発行されたGitHub Pages URLをスマートフォンで開きます。

このMVPはサーバーAPIを使わず、データは閲覧中のブラウザのIndexedDBにだけ保存します。別端末・別ブラウザには自動同期されません。

## 将来Cloudflareドメインへつなぐ場合

アプリ内URLはすべて相対パスなので、次のどちらにも移しやすい構成です。

- GitHub Pagesをそのまま配信元にして、GitHub Pages側で独自ドメインを設定し、DNSをCloudflareで管理する
- リポジトリをCloudflare Pagesへ接続し、同じ静的ファイルをCloudflareから配信する

Cloudflare Pagesへ移す場合もビルド工程は不要です。将来サーバー同期やログインを追加する場合は、その時点でCloudflare Workers / D1等を追加する想定です。

> **重要:** IndexedDBは「ドメイン（Origin）単位」です。`USER.github.io` から独自ドメインへ切り替えると、同じ端末でも既存データは自動では引き継がれません。ドメイン移行前にGitHub Pages側でバックアップJSONを作成し、独自ドメイン側で読み込んでください。

## データ仕様（v1）

```js
{
  id: "UUID",
  date: "YYYY-MM-DD",
  genre: "novel" | "movie" | "anime",
  title: "...",
  author: "...",       // 小説のみ
  rating: 0 | 0.5 | ... | 5,
  note: "...",
  createdAt: "ISO8601",
  updatedAt: "ISO8601"
}
```

ジャンルは表示ラベルと内部値を分けているため、将来 `drama`、`manga`、`game` などを追加しやすくしています。

## 注意

IndexedDBは端末内保存です。ブラウザのサイトデータ削除、端末故障、ブラウザ変更などでは消える可能性があります。設定画面のバックアップJSONを定期的に別の場所へ保管してください。
