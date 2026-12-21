import { useState } from 'preact/hooks';
import { objects, starters, styles } from '@fstg/region-us-mi-se';
import { setupInstructions } from '../core/ai';
import { plantFile } from '../core/agentCatalog';
import { copyText, downloadText } from './download';

/** Plain links to the chat apps (new tab; no integration). */
export const AI_LINKS: [string, string][] = [
  ['ChatGPT', 'https://chatgpt.com/'],
  ['Claude', 'https://claude.ai/'],
  ['Gemini', 'https://gemini.google.com/'],
];

const choices = [
  {
    name: 'ChatGPT',
    label: 'ChatGPT Project instructions',
    link: 'https://chatgpt.com/',
    action: 'Start a ChatGPT Project',
    extra: (
      <>
        Prefer a{' '}
        <a href="https://chatgpt.com/gpts/editor" target="_blank" rel="noopener noreferrer">
          custom GPT
        </a>
        ? You’ll need a paid plan.
      </>
    ),
  },
  {
    name: 'Claude',
    label: 'Claude Project instructions',
    link: 'https://claude.ai/projects',
    action: 'Create a Claude Project',
  },
  {
    name: 'Gemini',
    label: 'Gem instructions',
    link: 'https://gemini.google.com/gems/create',
    action: 'Create a Gemini Gem',
  },
];
import { useStore } from './store';
import { rhythmPreference } from '@fstg/engine';
export function Setup({ short, onShort }: { short: boolean; onShort: (value: boolean) => void }) {
  const project = useStore().session?.project;
  const pref = project && rhythmPreference(project);
  const text =
    setupInstructions({ objectTypes: objects, styles, starters }) +
    (pref ? `\nDesign preference: ${pref.rhythm}. ${pref.notes}.` : '');
  const [choice, setChoice] = useState(0);
  const [status, setStatus] = useState('');
  const vendor = choices[choice]!;
  return (
    <details class="ai-setup small">
      <summary>{short ? 'My AI · short requests' : 'Set up my AI'}</summary>
      <label class="ai-short small">
        <input
          type="checkbox"
          checked={short}
          onChange={(e) => {
            onShort(e.currentTarget.checked);
          }}
        />{' '}
        My AI is already set up
      </label>

      <p>Save both files for shorter requests. Neither includes my plan.</p>
      <select
        aria-label="Choose your AI"
        value={choice}
        onChange={(e) => {
          setChoice(Number(e.currentTarget.value));
          setStatus('');
        }}
      >
        {choices.map((v, i) => (
          <option key={v.name} value={i}>
            {v.name}
          </option>
        ))}
      </select>
      <ol>
        <li>
          <a href={vendor.link} target="_blank" rel="noopener noreferrer">
            {vendor.action}
          </a>
          {choice === 0 ? ' (free).' : '.'}
        </li>
        <li>Paste the instructions into {vendor.label}.</li>
        <li>Upload plants.json to {choice === 0 ? 'Project files' : 'Knowledge'} and save.</li>
        <li>Use the same {choice === 2 ? 'Gem' : 'Project'} for short requests.</li>
      </ol>
      {vendor.extra && <p>{vendor.extra}</p>}

      <div class="ai-row">
        <button
          onClick={async () =>
            setStatus(
              (await copyText(text))
                ? 'Instructions copied'
                : 'Select the instructions below to copy them.',
            )
          }
        >
          Copy instructions
        </button>
        <button onClick={() => downloadText('plants.json', plantFile())}>
          Download plants.json
        </button>
        <button onClick={() => downloadText('instructions.txt', text, 'text/plain;charset=utf-8')}>
          Download instructions
        </button>
      </div>
      {status && <p role="status">{status}</p>}
      {status.startsWith('Select') && (
        <textarea aria-label="Instructions" readOnly value={text} rows={5} />
      )}
      <div class="ai-open">
        {AI_LINKS.map(([name, href]) => (
          <a key={name} class="btn" href={href} target="_blank" rel="noopener noreferrer">
            Open {name} <span aria-hidden="true">↗</span>
            <span class="sr-only"> (opens in a new tab)</span>
          </a>
        ))}
      </div>
    </details>
  );
}
