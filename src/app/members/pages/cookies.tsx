import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Table, proportional} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {memberPaths} from '../navigation';
import {MemberPage} from '../ui';

type CookieRow = {
  name: string;
  purpose: string;
  duration: string;
};

const cookies: CookieRow[] = [
  {
    name: 'quorum_member',
    purpose: 'Sesiunea ta de membru. Token opac; serverul păstrează doar hash-ul lui. HttpOnly, SameSite=Lax.',
    duration: '30 de zile sau până la deconectare / ștergerea contului',
  },
  {
    name: 'quorum.session_token',
    purpose: 'Sesiunea administratorului, doar în zona de administrare (Better Auth). HttpOnly.',
    duration: '8 ore',
  },
  {
    name: 'quorum.session_data',
    purpose: 'Datele de sesiune pentru interfața de administrare (Better Auth). HttpOnly.',
    duration: '8 ore',
  },
];

const storageRows = [
  {
    name: 'quorum_error_reporting_consent',
    purpose: 'Reține că ai acceptat raportarea erorilor din browser. Fără ea, Sentry nu pornește în browser.',
  },
  {
    name: 'quorum:proposal:youtube-monitoring',
    purpose: 'Reține un comutator „susțin” pe pagina publică demonstrativă.',
  },
];

export default function CookiesPage() {
  return (
    <MemberPage
      eyebrow="Cookie-uri"
      title="Doar ce este necesar ca site-ul să funcționeze."
      description="Quorum nu folosește analytics, publicitate, pixeli de urmărire sau cookie-uri de marketing."
      backHref={memberPaths.privacy}
      backLabel="Nota de confidențialitate">
      <Banner
        status="info"
        title="Prototip · politică în revizuire"
        description="Această politică este scrisă pentru prototip și va fi revizuită înainte de beta. Dacă apare analytics, politica și bannerul de consimțământ trebuie schimbate înainte."
      />

      <VStack gap={3} width="100%">
        <Text size="lg" weight="semibold">Cookie-uri esențiale</Text>
        <Table
          data={cookies}
          columns={[
            {key: 'name', header: 'Nume', width: proportional(1)},
            {key: 'purpose', header: 'Scop', width: proportional(1)},
            {key: 'duration', header: 'Durată', width: proportional(1)},
          ]}
          density="compact"
          dividers="rows"
        />
      </VStack>

      <Card padding={6}>
        <VStack gap={4} hAlign="start">
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">Stocare locală</Text>
            <Text as="p" color="secondary">
              Două chei funcționale sunt păstrate în browser, nu ca cookie-uri: acordul pentru
              raportarea erorilor și un comutator demonstrativ pe pagina publică. Nu sunt trimise
              la fiecare cerere și nu urmăresc navigarea.
            </Text>
            {storageRows.map(row => (
              <Text key={row.name} as="p" color="secondary">
                <Text weight="semibold">{row.name}</Text> — {row.purpose}
              </Text>
            ))}
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">Ce nu folosim</Text>
            <Text as="p" color="secondary">
              Fără Google Analytics, Plausible, Matomo, PostHog sau altceva similar. Fără pixeli
              Meta/Google/TikTok, remarketing sau reclame. Fără înregistrarea sesiunii, heatmap-uri
              sau fingerprinting. Fără embed-uri terțe care setează cookie-uri.
            </Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">Raportarea erorilor</Text>
            <Text as="p" color="secondary">
              Raportarea erorilor din browser este oprită implicit și pornește doar dacă o accepți.
              Configurația dezactivează informațiile despre utilizator, cookie-urile, anteturile,
              conținutul cererilor și parametrii din URL. Raportările de server nu conțin numele,
              cookie-urile sau conținutul cererilor.
            </Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">Cum le controlezi</Text>
            <Text as="p" color="secondary">
              Deconectarea șterge cookie-ul de membru și rândul sesiunii. Ștergerea contului șterge
              și consimțământul pentru raportarea erorilor. Din setările browserului poți bloca sau
              șterge toate cookie-urile; zona de membru nu te va mai ține conectat, dar paginile
              publice funcționează. Pentru că folosim doar cookie-uri esențiale, nu există banner
              „acceptă tot”; raportarea erorilor are propriul opt-in.
            </Text>
          </VStack>
          <HStack gap={2} wrap="wrap">
            <Button label="Nota de confidențialitate" href={memberPaths.privacy} />
            <Button label="Privacy notice (EN)" href={memberPaths.privacyEn} />
          </HStack>
        </VStack>
      </Card>
    </MemberPage>
  );
}
