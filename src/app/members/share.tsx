import {DropdownMenu, DropdownMenuItem} from '@astryxdesign/core/DropdownMenu';
import {VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {useState} from 'react';

export type ShareKind = 'assembly' | 'proposal';

/**
 * A public share link. It is always the bare page path: query strings and
 * hashes are dropped so a member/vote parameter can never slip into a link.
 */
export function shareUrl(path: string, origin?: string) {
  const clean = path.split(/[?#]/)[0];
  if (!origin) return clean;
  try {
    return new URL(clean, origin).href;
  } catch {
    return clean;
  }
}

/**
 * Short Romanian share text: what it is, why it matters, one call to action.
 * It never mentions how anyone intends to vote and never contains a member id.
 */
export function shareText({
  kind,
  title,
  society,
}: {
  kind: ShareKind;
  title: string;
  society: string;
}) {
  if (kind === 'assembly') {
    return [
      `Adunarea generală ${society}: „${title}”.`,
      'Punctele agendei arată ce se decide și ce înseamnă pentru drepturile tale.',
      'Deschide agenda:',
    ].join(' ');
  }
  return [
    `Propunere Quorum pentru ${society}: „${title}”.`,
    'Poate ajunge la societate dacă o susțin suficienți membri.',
    'Vezi de ce contează și susține ideea:',
  ].join(' ');
}

async function copyValue(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    // Insecure contexts and older browsers have no clipboard API. Let the person
    // copy the text from a prompt instead of failing silently.
    window.prompt('Copiază linkul', value);
    return false;
  }
}

export function ShareMenu({
  kind,
  title,
  society,
  path,
  size = 'md',
}: {
  kind: ShareKind;
  title: string;
  society: string;
  path: string;
  size?: 'sm' | 'md';
}) {
  const [notice, setNotice] = useState('');
  const url = shareUrl(path, typeof window === 'undefined' ? undefined : window.location.origin);
  const text = shareText({kind, title, society});

  async function webShare() {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({title: `${title} · Quorum`, text, url});
      } catch {
        // The share sheet was dismissed; nothing else to do.
      }
      return;
    }
    const copied = await copyValue(`${text} ${url}`);
    setNotice(copied ? 'Browserul nu are fereastră de distribuire. Textul a fost copiat.' : '');
  }

  function whatsapp() {
    const message = encodeURIComponent(`${text} ${url}`);
    window.open(`https://wa.me/?text=${message}`, '_blank', 'noopener,noreferrer');
    setNotice('WhatsApp s-a deschis într-o filă nouă. Lipește mesajul acolo.');
  }

  async function copyLink() {
    const copied = await copyValue(url);
    setNotice(copied ? 'Linkul a fost copiat. Poți să îl trimiți oriunde.' : '');
  }

  // Instagram has no public web-share endpoint, so a link cannot be handed to it
  // directly. We copy the text to the clipboard and open Instagram: the person
  // pastes it into a story or a message, and the link stays a plain page URL.
  async function instagram() {
    const copied = await copyValue(`${text} ${url}`);
    window.open('https://www.instagram.com/', '_blank', 'noopener,noreferrer');
    setNotice(copied
      ? 'Textul a fost copiat. Instagram nu are link de distribuire: lipește textul în story sau mesaj.'
      : 'Instagram nu are link de distribuire. Copiază textul și lipește-l în story sau mesaj.');
  }

  return (
    <VStack gap={1} hAlign="start">
      <DropdownMenu
        button={{label: 'Distribuie', variant: 'secondary', size}}
        placement="below"
        alignment="end"
        items={[
          {
            label: 'Distribuie…',
            icon: 'externalLink',
            description: 'Fereastra de distribuire a telefonului sau a browserului.',
            onClick: () => void webShare(),
          },
          {
            label: 'WhatsApp',
            icon: 'externalLink',
            description: 'Deschide WhatsApp cu mesajul pregătit.',
            onClick: whatsapp,
          },
          {
            label: 'Copiază linkul',
            icon: 'copy',
            description: 'Copiază doar adresa paginii, fără date despre tine.',
            onClick: () => void copyLink(),
          },
          {
            label: 'Instagram',
            icon: 'externalLink',
            description: 'Copiază textul și deschide Instagram. Instagram nu are link de distribuire.',
            onClick: () => void instagram(),
          },
        ]}
      />
      {notice && <Text type="label" color="secondary">{notice}</Text>}
    </VStack>
  );
}
