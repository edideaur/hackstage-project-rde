import {VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {Text} from '@astryxdesign/core/Text';
import type Hls from 'hls.js';
import {useEffect, useRef, useState} from 'react';
import {radioStreamUrl} from '../../shared/radio';

export default function RadioPlayer() {
  const audio = useRef<HTMLAudioElement>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const player = audio.current;
    if (!player) return;
    let active = true;
    let hls: Hls | undefined;

    if (player.canPlayType('application/vnd.apple.mpegurl')) {
      player.src = radioStreamUrl;
    } else {
      void import('hls.js/light').then(({default: Player}) => {
        if (!active) return;
        if (!Player.isSupported()) {
          setUnavailable(true);
          return;
        }
        const client = new Player({enableWorker: false, maxBufferLength: 12});
        hls = client;
        client.on(Player.Events.ERROR, (_event, error) => {
          if (active && error.fatal) setUnavailable(true);
        });
        client.loadSource(radioStreamUrl);
        client.attachMedia(player);
      }).catch(() => {
        if (active) setUnavailable(true);
      });
    }

    return () => {
      active = false;
      hls?.destroy();
      player.removeAttribute('src');
      player.load();
    };
  }, []);

  return <VStack gap={2}>
    <Text type="label" weight="semibold">Listen live</Text>
    <audio ref={audio} controls preload="none" aria-label="BBC Radio 2 live stream"
      style={{width: '100%'}} onError={() => setUnavailable(true)} />
    {unavailable && <Text as="p" role="status">
      Live playback is unavailable here. <Link href="https://www.bbc.co.uk/sounds/play/live/bbc_radio_two" isExternalLink>
        Open BBC Sounds
      </Link>
    </Text>}
  </VStack>;
}
