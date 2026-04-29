// ストブラリ — 設定ページ /settings (refined-7 新設)
//
// 役割:
//   Gemini API キーの入力・保存・削除を行う本人ローカル専用ページ。
//
// セキュリティ:
//   - キーは localStorage に保存(本人 PC ブラウザ内のみ)。サーバへ送信しない。
//   - input type="password" でマスク表示。
//   - エラーメッセージにキーを含めない。
//
// 補足:
//   gemini-2.0-flash-lite の無料枠は 1日1000リクエスト(2026-04時点)。
//   超過すると Google Cloud Billing で課金される可能性があるため、本人説明文を画面に出す。

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  getGeminiApiKey,
  setGeminiApiKey,
  clearGeminiApiKey,
} from '../lib/settings.js';

export default function Settings() {
  const [keyValue, setKeyValue] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [savedAt, setSavedAt] = useState(null);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    const v = getGeminiApiKey();
    if (v) setKeyValue(v);
  }, []);

  const showToast = (msg, type = 'info') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const handleSave = () => {
    const trimmed = keyValue.trim();
    if (trimmed === '') {
      showToast('キーが空です。削除する場合は「削除」ボタンを押してください', 'warn');
      return;
    }
    const ok = setGeminiApiKey(trimmed);
    if (ok) {
      setSavedAt(new Date().toISOString());
      showToast('保存しました', 'ok');
    } else {
      showToast('保存に失敗しました(localStorage が利用できない環境です)', 'warn');
    }
  };

  const handleClear = () => {
    if (!window.confirm('Gemini API キーを削除しますか?')) return;
    clearGeminiApiKey();
    setKeyValue('');
    setSavedAt(null);
    showToast('削除しました', 'ok');
  };

  return (
    <div className="settings-page">
      <h1>設定</h1>

      <section className="settings-section">
        <h2>Gemini API キー</h2>
        <p className="settings-hint">
          AI要約の自動生成に使うキーです。本人 PC のブラウザ(localStorage)にのみ保存され、
          外部サーバへ送信されません。
        </p>

        <div className="settings-row">
          <input
            type={showKey ? 'text' : 'password'}
            value={keyValue}
            onChange={(e) => setKeyValue(e.target.value)}
            placeholder="AIza... で始まるキー"
            className="settings-input"
            autoComplete="off"
            spellCheck={false}
          />
          <button
            type="button"
            onClick={() => setShowKey(!showKey)}
            className="settings-btn-ghost"
          >
            {showKey ? '隠す' : '表示'}
          </button>
        </div>

        <div className="settings-actions">
          <button type="button" onClick={handleSave} className="settings-btn-primary">
            保存
          </button>
          <button type="button" onClick={handleClear} className="settings-btn-danger">
            削除
          </button>
        </div>

        {savedAt && (
          <p className="settings-meta">
            最終保存: {new Date(savedAt).toLocaleString('ja-JP')}
          </p>
        )}

        {toast && <div className={`toast toast-${toast.type}`}>{toast.msg}</div>}
      </section>

      <section className="settings-section">
        <h2>キーの取得方法</h2>
        <ol className="settings-list">
          <li>
            <a href="https://aistudio.google.com/" target="_blank" rel="noopener noreferrer">
              Google AI Studio
            </a>
            にアクセスし、Google アカウントでログインします。
          </li>
          <li>「Get API key」→「Create API key」を選びます。</li>
          <li>発行されたキーをコピーし、上のフォームに貼り付けて「保存」を押します。</li>
        </ol>
      </section>

      <section className="settings-section">
        <h2>無料枠について</h2>
        <p className="settings-hint">
          gemini-2.0-flash-lite モデルは 2026-04 時点で 1 日 1000 リクエストまで無料です。
          超過すると Google Cloud Billing で課金される可能性があります(従量課金、現状の単価は
          Google AI 公式ドキュメントを参照)。
        </p>
        <p className="settings-hint">
          無料枠の範囲内で運用する想定です。AI要約は書籍ごとに 1 回生成すれば足りる用途なので、
          通常の使い方では枠を超えにくい設計にしています。
        </p>
      </section>

      <footer className="settings-footer">
        <Link to="/" className="back-link">← ダッシュボードへもどる</Link>
      </footer>
    </div>
  );
}
