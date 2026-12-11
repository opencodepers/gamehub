import { useMemo, useState } from 'react';
import { href } from '../lib/router';

const ISSUE_URL = 'https://github.com/opencodepers/gamehub/issues/new';

export function SuggestPage() {
  const [title, setTitle] = useState('');
  const [link, setLink] = useState('');
  const [licence, setLicence] = useState('');
  const [notes, setNotes] = useState('');

  const ready = title.trim().length > 1 && /^https:\/\/\S+$/.test(link.trim()) && licence.trim().length > 1;

  const issueUrl = useMemo(() => {
    const body = [
      `**Game:** ${title.trim() || '(name)'}`,
      `**Play link:** ${link.trim() || '(https://…)'}`,
      `**Licence:** ${licence.trim() || '(SPDX id, e.g. MIT)'}`,
      notes.trim() ? `**Notes:** ${notes.trim()}` : '',
      '',
      'Checklist for the catalogue:',
      '- [ ] Open-source licence, no non-commercial clause',
      '- [ ] Free to play, no account needed',
      '- [ ] The game itself loads in a browser',
      '- [ ] The play link answers 200',
    ]
      .filter(Boolean)
      .join('\n');
    const params = new URLSearchParams({ title: `Suggest: ${title.trim() || 'a game'}`, body, labels: 'suggestion' });
    return `${ISSUE_URL}?${params.toString()}`;
  }, [title, link, licence, notes]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Suggest a game</h1>
          <p className="page-sub">Fill this in and it opens a GitHub issue with the details already written.</p>
        </div>
        <a className="page-sub" href={href('/games')}>
          Back to all games
        </a>
      </div>

      <form className="suggest-form" onSubmit={(event) => event.preventDefault()}>
        <label>
          <span>Game name</span>
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="SuperTuxKart" required />
        </label>
        <label>
          <span>Play link (https)</span>
          <input
            value={link}
            onChange={(event) => setLink(event.target.value)}
            placeholder="https://example.com/play/"
            inputMode="url"
            required
          />
        </label>
        <label>
          <span>Licence (SPDX id)</span>
          <input value={licence} onChange={(event) => setLicence(event.target.value)} placeholder="MIT" required />
        </label>
        <label>
          <span>Notes (optional)</span>
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            rows={3}
            placeholder="What kind of game is it, and does it allow framing?"
          />
        </label>

        <div className="suggest-actions">
          <a
            className={`btn btn-primary${ready ? '' : ' is-disabled'}`}
            href={ready ? issueUrl : undefined}
            aria-disabled={!ready}
            target="_blank"
            rel="noreferrer noopener"
            onClick={(event) => {
              if (!ready) event.preventDefault();
            }}
          >
            Open the issue on GitHub
          </a>
          <span className="page-sub">
            {ready ? 'The issue opens in a new tab. You still press Submit there.' : 'Name, https link and licence are needed.'}
          </span>
        </div>
      </form>

      <section className="panel" style={{ marginTop: 20 }}>
        <h2>What gets accepted</h2>
        <p>
          Open-source licence with no non-commercial clause, free to play, a real web build, and a play link that
          answers. A screenshot is taken from the build itself, so a game with no working page cannot be added.
        </p>
      </section>
    </>
  );
}
