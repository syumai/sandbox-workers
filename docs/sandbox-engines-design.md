# sandbox-engines 設計案

2026-12-27 · プロジェクト名は `sandbox-engines`、npm scope は `@sandbox-engines` に決定。パッケージ構成、API、移行手順はレビュー用の提案。

**sandbox-engines は、複数言語の Wasm 実行エンジンを JavaScript から共通のインタフェースで利用できるライブラリ群とする。** sandbox-workers はその利用者として、Cloudflare Workers 上での呼び出し、状態の永続化、デプロイを担う。

最初の判断基準は、既存の sandbox-workers 利用者がコードを変更せずに済み、同時に perl-deploy が配布済み JavaScript を書き換えずに Perl を直接起動できること。

## 初期実装の到達点

この節は実装済みの範囲を示す。以下の設計案には未対応の機能も含む。

- [5 言語の直接実行 API](../packages/engines/README.md) は Node.js と workerd で共通。5 言語とも同一ハンドルでの連続評価と変数の保持に対応する。`sandbox.stateful` で判別できる。
- [共通契約](../packages/engines/core/src/index.ts) と WASI・wasmify の低レベル処理を切り出した。Workers 側では従来のエラー型とマウント識別子を再エクスポートする。
- [Perl の直接実行](../packages/engines/perl/README.md) は Node.js と workerd の両方で同じ createSandbox を使う。既存の Worker と共有するのは Wasm、標準ライブラリ、ホスト処理、応答デコーダー。セッションの初期化・評価・復元も共通化し、Worker は永続化と RPC を担当する。
- Python と Perl では読み取り専用のマウントと書き込み可能な `createWorkspace()` を利用できる。`files()` で保存したファイルを次のインスタンスに渡せる。直接 API はインタープリターのメモリ復元を公開しない。
- [PSGI の検証](../tests/integration/perl-deploy.mjs) は perl-deploy のアダプタと Hello サンプルをそのまま読み込み、同じインスタンスで 2 回の POST 相当の処理を確認する。デプロイ API、ネットワーク経由の疎通、永続 CGI は検証対象外。

### ローカルでの再現

リポジトリのルートで実行する。最後のコマンドには手元の perl-deploy チェックアウトを指定する（検証時のコミットは 5825e09）。

```sh
pnpm install --frozen-lockfile
pnpm run build:languages
pnpm run build:packages
pnpm run check
pnpm test
node tests/integration/perl-deploy.mjs ../perl-deploy
```

配布上の注意点として、Workers 側の core と interpreter は新たに `@sandbox-engines/core` に依存する。ローカルでは workspace リンクと tarball で解決する。両 scope のバージョンを tagpr で揃え、リリース PR のマージ時に GitHub Actions から engines、Workers の順に公開する。初回は各パッケージで npm Trusted Publishing の設定が必要。

## 1. 背景と設計判断

[設計開始時の sandbox-workers](https://github.com/syumai/sandbox-workers/tree/38aa50e7eaf6db0e6276ab9134b319842d86e677) には、すでに言語共通の [Engine と SessionInstance](https://github.com/syumai/sandbox-workers/blob/38aa50e/packages/interpreter/src/engine.ts) がある。単発実行では Worker が Engine.run を呼ぶ。セッション実行では呼び出し元の Sandbox Durable Object（DO）が共有ファイルを管理し、言語別 Worker 側の Interpreter DO がインスタンスを再利用・復元する。

Engine 自体は Cloudflare のクラスを直接使わない。一方、入出力は sandbox-workers の実行プロトコルや Workspace に結び付いている。言語パッケージも Worker とメタデータを主に公開しており、利用者が言語の評価処理だけを組み込む入口がない。

[perl-deploy の設計](https://github.com/yusukebe/perl-deploy/blob/5825e09/docs/design.md) は、この境界が問題になる例である。

- 読み取り専用の PSGI アプリは、Dynamic Worker の isolate 内でロード済みの Perl を再利用する。
- CGI と永続化を指定したアプリは、アプリごとの DO でリクエストを直列化する。毎回 Perl を起動し直し、ファイルの変更だけを SQLite に保存する。
- どちらにも独自のライフサイクルがある。[ビルド処理](https://github.com/yusukebe/perl-deploy/blob/5825e09/packages/server/build/perl-runtime.ts) は @sandbox-workers/perl 0.2.0 を固定し、10 件の文字列置換と bootPerl の追記で必要な機能を取り出している。

**方針**　既存の interpreter から汎用の実行処理を切り出す。言語を選ぶのはアプリの組み立て時だけとし、実行処理は共通インタフェースに依存させる。Cloudflare 固有の用語や型を sandbox-engines の公開 API に持ち込まない。

**初期スコープ外**　PSGI・CGI、CPAN の収集、HTTP への変換、Dynamic Worker の割り当て、永続化先の選択は利用アプリが担う。ブラウザを含む全環境のサポートや、独立リポジトリへの移動も初回リリースの前提にはしない。

## 2. 提案する構造

矢印は呼び出しまたは利用の向きを表す。左右の経路は同じ言語実装に合流する。

```mermaid
flowchart TB
  subgraph SW["sandbox-workers · Cloudflare Workers への統合"]
    A["アプリ / core SDK"] -->|単発| W["言語別 Worker"]
    A -->|セッション| S["Sandbox DO · 共有ファイルの正本"]
    S -->|Service Binding| W
    W -->|セッション| D["Interpreter DO · 復元と永続化"]
    W -->|単発| H["Workers アダプタの評価処理"]
    D --> H
  end
  P["perl-deploy / Node.js 等"] --> L
  H --> L
  subgraph Engines["sandbox-engines · 直接利用可能な実行基盤"]
    L["言語別パッケージ · 名前付きエンジン"]
    L --> C["共通処理 · 制限 / 仮想 FS / WASI"]
    L --> G["言語別 Driver と Wasm"]
    C --> G
  end
```

### パッケージ境界

| パッケージ案 | 責務 |
| --- | --- |
| `@sandbox-engines/core` | 共通の型、エラー、制限、仮想 FS。WASI や wasmify は必要な実装だけが読み込めるようにする |
| `@sandbox-engines/{lang}` | 名前付きエンジン、言語別 Driver、Wasm、必要な標準ライブラリ |
| `@sandbox-workers/core` | 既存 SDK、Sandbox DO、共有ファイルの正本、同期プロトコル |
| `@sandbox-workers/interpreter` | Worker、RPC、Interpreter DO、実行結果の変換、SQLite 保存。将来の名称候補は `@sandbox-workers/adapter` |
| `@sandbox-workers/{lang}` | 対応する言語実装と Workers アダプタを組み合わせ、既存の Worker エクスポートを維持 |
| `@sandbox-workers/cli` | デプロイ用プロジェクトを生成 |

依存方向は **sandbox-workers → sandbox-engines** に限定する。sandbox-engines は型も含めて @sandbox-workers/* と cloudflare:workers に依存しない。core は各言語を import しない。Perl だけを使うアプリに他言語の Wasm は含めない。

まず同一 monorepo 内で npm scope と依存関係を分ける案を推す。アダプタと新 API を同時に変更・検証できる。リポジトリを分ける時期はリリース周期や保守体制を見て決める。名称の採用と GitHub 組織・npm scope の取得は別作業とする。

## 3. v0.3.0 の API と移行計画

`@sandbox-engines/core` が `createSandbox(engine, options?)` を公開する。言語別の factory をそのまま登録する案でも動的な選択はできるが、制限値の検証やハンドルの管理が各 factory に残る。そこで言語側は ID、既定の fuel、状態保持の可否、初期化処理を渡し、core が制限値の検証、同時実行の拒否、無効化、破棄を担当する。core に言語の一覧や Wasm は登録しない。

```ts
import { createSandbox, type SandboxEngine } from '@sandbox-engines/core'
import { perl } from '@sandbox-engines/perl'

async function run(engine: SandboxEngine, code: string) {
  using sandbox = await createSandbox(engine)
  return await sandbox.evaluate(code)
}

const result = await run(perl, '"Hello"')
```

- 0.2.x の言語別 `createSandbox(options)` を廃止する。言語パッケージからは名前付きエンジンを読み込む。呼び出し側は core を明示的に依存に加える。
- JavaScript は共通の SpiderMonkey セッションを使う。Python、Perl、Ruby、PHP は `@sandbox-engines/core/wasmify` で初期化、評価、スナップショットの復元を行う。単発実行と継続実行のスコープ、Perl のネイティブ値、PHP の一時ディレクトリなど、言語固有の挙動は各ドライバーに残す。Worker アダプタが作業ディレクトリの制約と RPC の応答形式を扱い、Durable Object が保存と寿命を管理する。
- Dynamic Workers 用のモジュール配布は別作業とする。関数を持つエンジンオブジェクトを別 isolate に転送しない。
- この変更の PR に `minor` ラベルを付け、既存のパッチリリース PR を先にマージせず、tagpr の更新後に両スコープ全14パッケージと5言語の metadata が同じ 0.3.0 になったことを確認する。
- CI で同一コミットの tarball を隔離環境で検証し、リリース PR のマージで engines の core・5言語、workers の core・interpreter・5言語・CLI の順に公開する。npm 公開完了後に両サイトと Playground を更新し、テンプレートの再固定 PR を検証する。

### 最小契約

```ts
export function createSandbox(engine: SandboxEngine, options?: SandboxOptions): Promise<Sandbox>

export interface SandboxOptions {
  env?: Record<string, string>
  cwd?: string
  mounts?: Record<string, ReadonlyMount | Workspace>
  limits?: Partial<{
    fuel: number
    codeBytes: number
    outputBytes: number
    outputChunks: number
    resultBytes: number
  }>
}

export interface Sandbox extends Disposable, AsyncDisposable {
  readonly stateful: boolean
  readonly invalid: boolean
  evaluate(code: string): Promise<EvaluationResult>
  close(): void
}

type Output = { stdout: string; stderr: string }
export type EvaluationResult = Output & (
  | { ok: true; value: unknown }
  | { ok: false; error: { name: string; message: string } }
)
```

- 1 インスタンスは 1 つの実行環境を表す。別ユーザー間で使い回さない。評価ごとに fuel と出力カウンタをリセットする。初期化にも別途上限を適用する。
- ゲストの例外は失敗結果として返す。Wasm trap や回復不能な fuel 超過ではインスタンスを無効化し、再利用を拒否する。ホスト側は破棄して再生成する。`using` と `await using` は、正常終了時も例外時もスコープを抜けるときに `close()` と同じ処理を行う。複数回の解放は安全。複数リクエストにまたがって保持する場合は、所有者が最後に `close()` を呼ぶ。
- 同一インスタンスで評価が重なった場合は拒否する。アプリが必要とする読み込み・評価・保存全体の直列化はホストが担う。
- 一つのインスタンスで評価を繰り返せること、変数を保持できること、スナップショットから復元できることは別々に扱う。5 言語とも連続評価に対応する。未対応の機能を要求された場合は明示的に失敗させる。
- 変更差分の取得、バイナリ入出力、snapshot / restore は拡張インタフェースの候補。Perl の戻り値は文字列から始め、全言語に JSON 変換を強制しない。

### perl-deploy での利用イメージ

```ts
const sandbox = await createSandbox(perl, {
  mounts: { '/app': { files, readonly: true } },
  cwd: '/app',
  limits: { fuel: 2_000_000_000 },
})
// 初期化時に一度だけ評価し、成功したインスタンスをアプリ単位で保持する
const loaded = await sandbox.evaluate(bootstrapCode)
if (!loaded.ok) {
  sandbox.close()
  throw new Error(loaded.error.message)
}
```

上記の fuel は perl-deploy の設定例。共通の既定値にはしない。実際のホストは初期化中の例外でも破棄し、各評価後に invalid を確認する。Workers 側の既存の runCode、getSandbox、コードコンテキスト API は維持する。

## 4. 実装上の境界と制約

| 項目 | sandbox-engines | sandbox-workers または利用アプリ |
| --- | --- | --- |
| ファイル | 読み取り専用・書き込み可能マウント、ファイル操作、変更・削除の列挙 | 正本、同期、競合の扱い、保存先 |
| 状態 | インスタンスの生成・破棄、対応言語でのメモリ取得・復元 | 保存の判断、DO の寿命、SQLite チャンク、失効 |
| 上限 | fuel、出力、戻り値、Wasm 応答の検査 | リクエスト上限、テナント別の予算、Worker の CPU 制限 |
| アセット | エンジンと標準ライブラリの公開、バージョン識別 | バンドル、Dynamic Worker への受け渡し、キャッシュの寿命 |
| 互換性 | 各言語の値・例外を共通結果に変換 | SDK の既存の結果形式、HTTP ステータス、ログの公開範囲 |

### ファイルと復元

- マウント先は絶対パス、配下のファイル名は相対パスとする。親ディレクトリへの脱出、マウントの衝突、読み取り専用領域への変更を拒否する。書き込み可能な初期データは実行間で共有しない。
- 既存 Workspace の差分検出を活用し、内部の WASI ディレクトリ構造は公開しない。ファイルの永続化だけなら Wasm メモリの保存は不要。
- 既存 snapshot は preopen の順序に依存する。復元時はエンジンのビルド、形式、マウント構成の互換性を検証する。旧形式を読めない変更では、移行または再初期化の方針をリリース前に示す。

### 制限と WASI

- 現行の Perl ではコード 64 KiB、HTTP リクエスト 96 KiB、ログ合計 32 KiB / 200 チャンク、JSON 結果 64 KiB、内部応答 128 KiB が別々に検査される。Workers の既定値は維持し、直接実行時はホストが用途に応じて設定する。内部応答は結果とログを含むため、設定の整合性も検証する。
- Wasm の最大メモリはビルド時の制約を受ける。設定で任意に増やせるとは保証しない。ゲストの fuel でホスト処理やアプリ全体のメモリを制限できるとも仮定しない。
- truncate は書き込み権限と容量を検査する。未対応操作は可能な範囲で適切な失敗を返す。flock、chmod、alarm の無条件成功や UID 0 の模倣は共通の既定動作にしない。古い CGI に必要な互換動作は個別に検証する。

### アセットと起動コスト

公開サブパスから engine.wasm と必要な stdlib.bin を解決できるようにする。Node.js での読み込みと Workers の静的 Wasm import は異なるため、コンパイル済みモジュールやアーカイブをホストが渡す経路も試作する。Dynamic Worker を構成する親には Wasm のバイト列も必要になる。

標準ライブラリはアーカイブ単位で展開済みの読み取り専用データを再利用する案を計測する。可変のファイルツリーと FD は共有しない。新規起動の CPU 時間と保持メモリの両方で採否を決める。

## 5. 移行と受け入れ条件

1. **既存契約を固定する。** 単発・セッションの結果、ログ、例外、制限超過、復元をテスト化する。最初は既存 Engine を Workers 側の変換層として残す。
2. **Perl で縦に切り出す。** WASI、wasmify、仮想 FS の必要部分と Perl Driver を分離する。Node.js と workerd で同じ公開 API を使い、単発評価と再利用を検証する。
3. **二つの利用者で検証する。** sandbox-workers の Perl Worker を新実装に接続し、perl-deploy では読み取り専用 PSGI を先に、書き込みを伴う CGI を次に検証する。
4. **他言語に広げる。** Python、JavaScript、Ruby に同じ契約テストを適用する。言語固有の制約を明記し、既存の対応機能を維持する。

### 最初のリリースで確認すること

- [ ] Node.js から Cloudflare のモックなしで起動できる。依存グラフに Workers 固有の import がない。
- [ ] 同一インスタンスで Perl の状態を保持でき、別インスタンスに状態・ログ・書き込みが漏れない。
- [ ] ゲストの die 後は再評価でき、trap 後は再利用できない。各上限の境界値を検査する。
- [ ] 既存の Workers 単発実行、共有 Workspace、DO 再生成後の復元、既存パッケージの import が動作する。
- [ ] perl-deploy の PSGI サンプルが dist/worker.js の書き換え、内部関数の参照、node_modules 内の固定パスなしで動く。
- [ ] CGI の後続検証で、作成・更新・削除が次のリクエストに反映される。残る互換パッチと必要な前提を記録する。

## 6. レビューで決めること

1. 直接実行のオブジェクト名は Sandbox と Interpreter のどちらにするか。既存の永続 Sandbox と同時に使う例で判断する。
2. 評価を同期にするか Promise に統一するか。既存の同期的な session 実行と DO 内の処理順序への影響を確認する。
3. 単発専用の言語と再評価可能な言語を、型と実行時の機能情報でどう区別するか。
4. アセットの自動解決と明示的な注入をどの環境で提供するか。Perl の memory64 を含め、対応環境を実測して明記する。
5. 既存 interpreter パッケージの改名、独立リポジトリ化、バイナリ引数の導入をいつ行うか。いずれも初回の切り出しとは独立に判断できる。

## 参照実装

- [Perl Worker の組み立て](https://github.com/syumai/sandbox-workers/blob/38aa50e/packages/perl/src/worker.ts)・[Perl Driver](https://github.com/syumai/sandbox-workers/blob/38aa50e/packages/perl/src/engine.mjs)
- [WASI](https://github.com/syumai/sandbox-workers/blob/38aa50e/packages/interpreter/src/wasi.ts)・[wasmify](https://github.com/syumai/sandbox-workers/blob/38aa50e/packages/interpreter/src/wasmify/embedded.ts)・[Workspace](https://github.com/syumai/sandbox-workers/blob/38aa50e/packages/core/src/workspace.ts)
- [perl-deploy の起動・保存処理](https://github.com/yusukebe/perl-deploy/blob/5825e09/packages/server/src/sandbox/index.ts)・[Dynamic Worker へのアセットの受け渡し](https://github.com/yusukebe/perl-deploy/blob/5825e09/packages/server/src/loader.ts)
