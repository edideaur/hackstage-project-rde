import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Table, proportional} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {memberPaths} from '../navigation';
import {useMemberSession} from '../session';
import {MemberPage} from '../ui';

type StorageRow = {
  data: string;
  purpose: string;
  retention: string;
};

const storageRows: StorageRow[] = [
  {
    data: 'Numele ales în cont',
    purpose: 'Să te recunoști în spațiul tău și să-ți arătăm contul.',
    retention: 'Până ștergi contul.',
  },
  {
    data: 'Apartenențe: societate, număr de membru (opțional), status',
    purpose: 'Să știm ce adunări și documente sunt relevante pentru tine.',
    retention: 'Până ștergi contul sau scoți societatea.',
  },
  {
    data: 'Intenții de vot pe punctele de agendă',
    purpose: 'Să-ți arătăm alegerea ta și să numărăm anonim opțiunile.',
    retention: 'Până ștergi contul sau retragi intenția.',
  },
  {
    data: 'Susțineri pentru propuneri',
    purpose: 'Să arătăm câte susțineri are o propunere. Numele apare doar dacă îl alegi.',
    retention: 'Până ștergi contul sau retragi susținerea.',
  },
  {
    data: 'Formulare de procură pregătite: numele mandatarului și instrucțiunile',
    purpose: 'Să poți pregăti textul pe care îl duci tu societății. Nu îl semnăm și nu îl trimitem.',
    retention: 'Până ștergi contul.',
  },
  {
    data: 'Sesiunea locală (cookie HttpOnly)',
    purpose: 'Să rămâi conectat pe acest dispozitiv, fără parolă.',
    retention: '30 de zile sau până te deconectezi.',
  },
  {
    data: 'Adresa de email (opțională), acordul și preferințele de email',
    purpose: 'Doar dacă o ceri, ca să primești categoriile de notificări pe care le bifezi.',
    retention: 'Până retragi acordul, golești adresa sau ștergi contul. Coada de trimitere se șterge după 90 de zile.',
  },
  {
    data: 'Dovada de apartenență (PDF, JPEG sau PNG)',
    purpose: 'Să verificăm apartenența pe care alegi să o dovedești. Fișierul este privat, nu public.',
    retention: 'Se șterge la 30 de zile după decizie. Rămâne doar decizia și data ei.',
  },
  {
    data: 'Punctele de agendă pe care le-ai deschis',
    purpose: 'Să-ți arătăm ce ai citit deja. O singură înregistrare pe punct, fără istoric de redeschideri.',
    retention: '12 luni.',
  },
  {
    data: 'Abonarea la notificări pe telefon, preferințele și orele liniștite',
    purpose: 'Să trimitem notificările pe care le pornești și să respectăm orele alese.',
    retention: 'Până oprești notificările. Un dispozitiv nefolosit 180 de zile este șters.',
  },
  {
    data: 'Numărul de întrebări puse despre documente',
    purpose: 'Să limităm abuzul. Textul întrebării nu este stocat.',
    retention: '90 de zile.',
  },
  {
    data: 'Jurnal tehnic de ștergere, export sau acțiune de administrare',
    purpose: 'Dovada că operația a fost făcută. Conține doar un identificator pseudonim, numere și un hash de IP, fără nume, telefon sau conținut.',
    retention: 'Emailul actorului și hash-ul de IP sunt anonimizate după 24 de luni; urma acțiunii rămâne.',
  },
  {
    data: 'Raportări tehnice de eroare',
    purpose: 'Să reparăm erori. Din browser pornesc doar după acord; serverul nu primește nume, cookie-uri, anteturi sau conținutul cererilor.',
    retention: 'Maximum 90 de zile.',
  },
];

function formatConsentDate(value: string | null) {
  if (!value) return 'nu este înregistrat';
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
}

export default function PrivacyPage() {
  const {member, isSignedIn} = useMemberSession();

  return (
    <MemberPage
      eyebrow="Datele tale"
      title="Ce știm, cât păstrăm și ce nu facem niciodată."
      description="Nota de confidențialitate a prototipului Quorum. Limba este româna simplă, fără formule pe care trebuie să le traduci."
      backHref={memberPaths.home}
      backLabel="Înapoi acasă">
      <Banner
        status="warning"
        title="Prototip · date demonstrative"
        description="Quorum este un prototip de hackathon. Datele despre adunări și documente sunt demonstrative până la confirmarea convocatorului oficial. Nu ținem voturi și nu primim procuri semnate."
      />

      <Card padding={6}>
        <VStack gap={4} hAlign="start">
          <Text size="lg" weight="semibold">Pe scurt</Text>
          <Text as="p" color="secondary">
            Ca să folosești Quorum ai nevoie de un cont local: un nume, societățile din care faci parte
            și acordul pentru a stoca intențiile și susținerile tale. Nu cerem număr de telefon, cod SMS,
            parolă sau date de plată. Nu trimitem datele tale societăților, labelurilor sau angajatorilor.
          </Text>
          <HStack gap={2} wrap="wrap">
            <Button label="Nota în engleză" href={memberPaths.privacyEn} />
            <Button label="Politica de cookie-uri" href={memberPaths.cookiePolicy} />
          </HStack>
        </VStack>
      </Card>

      <VStack gap={3} width="100%">
        <Text size="lg" weight="semibold">Ce stocăm, de ce și cât timp</Text>
        <Table
          data={storageRows}
          columns={[
            {key: 'data', header: 'Ce stocăm', width: proportional(1)},
            {key: 'purpose', header: 'De ce', width: proportional(1)},
            {key: 'retention', header: 'Cât timp', width: proportional(1)},
          ]}
          density="compact"
          dividers="rows"
        />
      </VStack>

      <Card padding={6}>
        <VStack gap={5} hAlign="start">
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">Pe ce bază legală</Text>
            <Text as="p" color="secondary">
              Stocarea intențiilor, susținerilor și formularelor pregătite se face pe baza acordului tău,
              pe care îl dai printr-o bifă goală la înscriere. Intențiile de vot și instrucțiunile de procură
              pot dezvălui o opinie politică, așa că le tratăm ca o categorie specială și ne bazăm pe
              consimțământul tău explicit. Contul și sesiunea sunt necesare ca să-ți oferim serviciul.
              Securitatea și prevenirea abuzului sunt interesul nostru legitim de a ține platforma
              funcțională. Poți retrage acordul oricând ștergând intenția, susținerea, formularul sau contul.
            </Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">Unde stau datele</Text>
            <Text as="p" color="secondary">
              Prototipul rulează pe infrastructura echipei. Pentru beta țintim o regiune din Uniunea
              Europeană; furnizorul și regiunea exactă se confirmă înainte de beta, iar nota va fi
              actualizată. Emailul (Resend) și raportarea erorilor sunt posibili subprocesatori, cu
              regiuni și acorduri de prelucrare în curs de confirmare; nu le folosim cu date reale
              până nu sunt semnate. Jurnalele tehnice ale serverului nu conțin numele tău, cookie-uri,
              anteturi sau conținutul cererilor. Raportarea erorilor din browser pornește doar dacă o
              accepți și merge către un serviciu separat, tot fără numele tău, fără cookie-uri și fără
              conținutul cererilor. Nu folosim analytics, pixeli de urmărire sau reclame.
            </Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">Cookie-uri</Text>
            <Text as="p" color="secondary">
              Folosim doar cookie-uri esențiale: sesiunea ta de membru și, doar în zona de administrare,
              sesiunea administratorului. Nu există cookie-uri de analytics, publicitate sau urmărire.
              Raportarea erorilor din browser este oprită până o accepți. Detalii în politica de cookie-uri.
            </Text>
            <Button label="Citește politica de cookie-uri" size="sm" href={memberPaths.cookiePolicy} />
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">Ce nu facem niciodată</Text>
            <Text as="p" color="secondary">
              Nu votăm în numele tău. Nu primim, nu semnăm și nu păstrăm procuri. Nu vindem date.
              Nu trimitem intențiile tale de vot către societăți, labeluri sau angajatori. Nu folosim
              analytics, pixeli de urmărire sau reclame. Nu îți cerem telefonul în prototip.
            </Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">Telefonul și verificarea</Text>
            <Text as="p" color="secondary">
              Prototipul nu colectează număr de telefon și nu trimite coduri SMS sau OTP. Verificarea
              telefonului și confirmarea apartenenței sunt amânate pentru beta. Dacă le vom adăuga, îți
              vom cere un acord separat, înainte de a colecta ceva.
            </Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">Drepturile tale</Text>
            <Text as="p" color="secondary">
              Poți descărca tot ce ținem despre tine într-un fișier JSON, poți corecta numele, limba și
              societățile din cont și poți șterge contul fără să ne scrii un email. Ștergerea elimină
              numele, apartenențele, dovezile, intențiile, susținerile, formularele pregătite, sesiunile
              și setările de notificări. Poți retrage acordul oricând, poți cere restricționarea sau te
              poți opune prelucrării bazate pe interesul legitim. Rămân doar numere anonime, fără nicio
              legătură cu tine. Pentru orice altă cerere: privacy@quorum.example (adresă demonstrativă,
              de înlocuit înainte de beta). Poți depune plângere la ANSPDCP
              (www.dataprotection.ro) sau la autoritatea ta locală.
            </Text>
          </VStack>

          <VStack gap={2} hAlign="start">
            <Text weight="semibold">Acordul tău</Text>
            {isSignedIn ? (
              <Text as="p" color="secondary">
                Ai dat acordul la {formatConsentDate(member?.consentAt ?? null)}
                {member?.consentVersion ? `, versiunea ${member.consentVersion}` : ''}.
                Poți descărca datele sau șterge contul din zona contului.
              </Text>
            ) : (
              <Text as="p" color="secondary">
                Încă nu ai un cont. La înscriere vei vedea o bifă goală pentru stocarea intențiilor
                și susținerilor; fără ea nu se creează contul.
              </Text>
            )}
            <HStack gap={2} wrap="wrap">
              {isSignedIn ? (
                <>
                  <Button label="Descarcă datele mele" href="/api/member/export" />
                  <Button label="Deschide contul" href={memberPaths.join} />
                </>
              ) : (
                <>
                  <Button label="Intră în cont" variant="primary" href={memberPaths.join} />
                  <Button label="Vezi societățile" href={memberPaths.societies} />
                </>
              )}
            </HStack>
          </VStack>
        </VStack>
      </Card>

      <Text color="secondary" type="label">
        Versiunea privacy-2026-12-12. Nota este scrisă pentru prototip și va fi revizuită juridic
        înainte de beta; DPAs-urile și regiunea de găzduire nu sunt încă confirmate. Nu conține
        promisiuni despre voturi: Quorum doar te ajută să înțelegi agenda și să-ți pregătești
        participarea. Nota în engleză și politica de cookie-uri sunt disponibile mai sus.
      </Text>
    </MemberPage>
  );
}
