import {DropdownMenu, DropdownMenuItem} from '@astryxdesign/core/DropdownMenu';
import {VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {useState} from 'react';
import {translate, type Language} from '../i18n/core';
import {useCopy} from '../i18n/provider';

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
  language = 'ro',
}: {
  kind: ShareKind;
  title: string;
  society: string;
  language?: Language;
}) {
  return translate(language, kind === 'assembly' ? 'share.assembly' : 'share.proposal', {
    title,
    society,
  });
}

async function copyValue(value: string, promptLabel: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    // Insecure contexts and older browsers have no clipboard API. Let the person
    // copy the text from a prompt instead of failing silently.
    window.prompt(promptLabel, value);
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
  const copy = useCopy();
  const [notice, setNotice] = useState('');
  const url = shareUrl(path, typeof window === 'undefined' ? undefined : window.location.origin);
  const text = shareText({kind, title, society, language: copy.language});

  async function webShare() {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({title: `${title} · Quorum`, text, url});
      } catch {
        // The share sheet was dismissed; nothing else to do.
      }
      return;
    }
    const copied = await copyValue(`${text} ${url}`, copy.t('share.copyPrompt'));
    setNotice(copied ? copy.t('share.copiedFallback') : '');
  }

  function whatsapp() {
    const message = encodeURIComponent(`${text} ${url}`);
    window.open(`https://wa.me/?text=${message}`, '_blank', 'noopener,noreferrer');
    setNotice(copy.t('share.whatsappOpened'));
  }

  async function copyLink() {
    const copied = await copyValue(url, copy.t('share.copyPrompt'));
    setNotice(copied ? copy.t('share.linkCopied') : '');
  }

  // Instagram has no public web-share endpoint, so a link cannot be handed to it
  // directly. We copy the text to the clipboard and open Instagram: the person
  // pastes it into a story or a message, and the link stays a plain page URL.
  async function instagram() {
    const copied = await copyValue(`${text} ${url}`, copy.t('share.copyPrompt'));
    window.open('https://www.instagram.com/', '_blank', 'noopener,noreferrer');
    setNotice(copy.t(copied ? 'share.instagramCopied' : 'share.instagramCopyManual'));
  }

  return (
    <VStack gap={1} hAlign="start">
      <DropdownMenu
        button={{label: copy.t('share.button'), variant: 'secondary', size}}
        placement="below"
        alignment="end"
        items={[
          {
            label: copy.t('share.webShare'),
            icon: 'externalLink',
            description: copy.t('share.webShareDescription'),
            onClick: () => void webShare(),
          },
          {
            label: copy.t('share.whatsapp'),
            icon: 'externalLink',
            description: copy.t('share.whatsappDescription'),
            onClick: whatsapp,
          },
          {
            label: copy.t('share.copyLink'),
            icon: 'copy',
            description: copy.t('share.copyLinkDescription'),
            onClick: () => void copyLink(),
          },
          {
            label: copy.t('share.instagram'),
            icon: 'externalLink',
            description: copy.t('share.instagramDescription'),
            onClick: () => void instagram(),
          },
        ]}
      />
      {notice && <Text type="label" color="secondary">{notice}</Text>}
    </VStack>
  );
}
