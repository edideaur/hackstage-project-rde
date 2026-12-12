import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {Icon} from '@astryxdesign/core/Icon';
import {VStack} from '@astryxdesign/core/Layout';
import {List, ListItem} from '@astryxdesign/core/List';
import {Heading, Text} from '@astryxdesign/core/Text';
import {useState} from 'react';
import {usePageEntrance} from '../use-page-entrance';
import {
  assembliesPath,
  catalogPath,
  copiesPath,
  labelsPath,
  membersPath,
  proposalsPath,
  recoveriesPath,
  reportPath,
  royaltiesPath,
  upfrPolicy,
  type QuorumWorkspace,
} from './navigation';

type SummaryRow = {label: string; description: string; href?: string};

function SummaryList({title, rows}: {title: string; rows: SummaryRow[]}) {
  return (
    <VStack gap={2}>
      <Heading level={2}>{title}</Heading>
      <List hasDividers>
        {rows.map(({label, description, href}) => (
          <ListItem
            key={label}
            label={<Text weight="medium">{label}</Text>}
            description={<Text color="secondary">{description}</Text>}
            endContent={href ? <Icon icon="chevronRight" size="sm" /> : undefined}
            href={href}
          />
        ))}
      </List>
    </VStack>
  );
}

function WorkspaceOverview({isStudio}: {isStudio: boolean}) {
  return (
    <Grid columns={{minWidth: 240, max: 2, repeat: 'fit'}} gap={5} align="start" width="100%">
      <Card padding={6}>
        <VStack gap={3} hAlign="start">
          <Icon icon={isStudio ? 'upload' : 'calendar'} size="lg" />
          <Text type="label" color="accent">{isStudio ? 'Punct de plecare · UPFR' : 'Document public · UPFR'}</Text>
          <Heading level={2}>{isStudio ? 'Raportul trimestrial YouTube' : 'Cum se împart banii?'}</Heading>
          <Text as="p" color="secondary">
            {isStudio
              ? 'Verifică ce trebuie să conțină raportul și ce poți corecta în catalog înainte de depunere.'
              : 'Citește pe scurt ce spune politica de repartizare UPFR din 2026 și ce poți verifica înaintea unei adunări.'}
          </Text>
          <Button
            variant="primary"
            label={isStudio ? 'Deschide raportarea' : 'Citește rezumatul'}
            href={isStudio ? reportPath : assembliesPath}
          />
          {isStudio && <Text type="label" color="secondary">Pilot propus: Global Records</Text>}
        </VStack>
      </Card>
      <SummaryList
        title={isStudio ? 'Operațiuni de catalog' : 'Ce poți face aici'}
        rows={isStudio ? [
          {label: 'Verificare catalog', description: 'ISRC, opere, cote și liste de interpreți.', href: catalogPath},
          {label: 'Copii pe YouTube', description: 'Compară tipurile de încărcări care merită verificate.', href: copiesPath},
          {label: 'Recuperări viitoare', description: 'Utilizări din străinătate și sume neidentificate.', href: recoveriesPath},
        ] : [
          {label: 'Adunări generale', description: 'Documente pe înțelesul tău și pași pentru participare.', href: assembliesPath},
          {label: 'Propuneri', description: 'Testează cum poți susține o propunere comună.', href: proposalsPath},
          {label: 'Drepturi și plăți', description: 'Separă estimările de plățile confirmate.', href: royaltiesPath},
        ]}
      />
    </Grid>
  );
}

const storageKey = 'quorum:proposal:youtube-monitoring';

function Proposal() {
  const [isSupported, setIsSupported] = useState(() => {
    try {
      return localStorage.getItem(storageKey) === 'supported';
    } catch {
      return false;
    }
  });

  function toggleSupport() {
    const next = !isSupported;
    try {
      if (next) localStorage.setItem(storageKey, 'supported');
      else localStorage.removeItem(storageKey);
    } catch {
      // The control still works in this view without storage.
    }
    setIsSupported(next);
  }

  return (
    <Card padding={6}>
      <VStack gap={3} hAlign="start">
        <Text type="label" color="accent">Propunere demonstrativă</Text>
        <Heading level={2}>Monitorizare independentă pe YouTube</Heading>
        <Text as="p" color="secondary">
          Cerem o verificare independentă a utilizărilor pentru care rapoartele nu arată toată activitatea.
        </Text>
        <Text role="status">{isSupported ? '1 susținere în acest browser' : '0 susțineri în acest browser'}</Text>
        <Button
          variant={isSupported ? 'secondary' : 'primary'}
          label={isSupported ? 'Retrage susținerea' : 'Susțin propunerea'}
          onClick={toggleSupport}
        />
        <Text type="label" color="secondary">
          Susținerea nu se trimite societății și nu reprezintă un vot în adunarea generală.
        </Text>
      </VStack>
    </Card>
  );
}

const pages = {
  [labelsPath]: {
    title: 'Studio pentru labeluri',
    description: 'Un singur loc pentru raportarea UPFR, verificarea catalogului și urmărirea copiilor pe YouTube.',
    body: <WorkspaceOverview isStudio />,
  },
  [reportPath]: {
    title: 'Raport YouTube pentru UPFR',
    description: 'Verifică ce trebuie să conțină raportul trimestrial pe baza politicii de repartizare din 2026.',
    body: <>
      <Banner status="info" title="Termen: 45 de zile după încheierea trimestrului"
        description="Raportul se depune cu o declarație pe proprie răspundere și poate fi auditat." />
      <SummaryList title="Câmpurile obligatorii" rows={[
        {label: 'Titlul', description: 'Titlul înregistrării.'},
        {label: 'Interpret / artist', description: 'Numele interpretului sau al artistului.'},
        {label: 'Cod ISRC', description: 'Identificatorul înregistrării, verificat în catalog.'},
        {label: 'Venit net (RON)', description: 'Venitul net din utilizări în România, conform politicii UPFR.'},
        {label: 'Număr de vizualizări', description: 'Vizualizările aferente înregistrării în perioada raportată.'},
      ]} />
      <Button label="Citește politica UPFR (PDF)" href={upfrPolicy} target="_blank" rel="noopener noreferrer" />
      <Text color="secondary">Importul fișierelor și exportul raportului nu sunt active în prototip.</Text>
    </>,
  },
  [catalogPath]: {
    title: 'Verificare catalog',
    description: 'Un plan de verificare pentru datele folosite la declarare și la potrivirea utilizărilor.',
    body: <SummaryList title="Ce verifici pentru fiecare societate" rows={[
      {label: 'UPFR · producători', description: 'Înregistrarea, codul ISRC și datele pentru raportarea YouTube.'},
      {label: 'UCMR-ADA · autori', description: 'Opera, autorii și cotele declarate.'},
      {label: 'CREDIDAM · interpreți', description: 'Componența, rolurile și identificatorii interpreților.'},
    ]} />,
  },
  [copiesPath]: {
    title: 'Copii pe YouTube',
    description: 'Verifică ce încărcări ale aceleiași înregistrări ar putea lipsi din raportul labelului.',
    body: <>
      <Banner status="info" title="Căutarea live nu este conectată"
        description="Această pagină arată cum vor fi separate rezultatele. Nu afișează vizualizări sau venituri estimate." />
      <SummaryList title="Categorii de rezultate" rows={[
        {label: 'Încărcare oficială', description: 'Versiunea publicată de artist sau label.'},
        {label: 'Reîncărcări și videoclipuri cu versuri', description: 'Posibile copii publicate pe alte canale.'},
        {label: 'Editări și versiuni accelerate', description: 'Rezultate de verificat manual înainte de a le lega de un ISRC.'},
      ]} />
    </>,
  },
  [recoveriesPath]: {
    title: 'Recuperări viitoare',
    description: 'Dosare pentru sumele care pot fi atribuite unei înregistrări sau unui titular de drepturi.',
    body: <SummaryList title="Fluxuri planificate" rows={[
      {label: 'Utilizări din străinătate', description: 'Pregătirea datelor despre înregistrări și interpreți pentru societățile partenere.'},
      {label: 'Sume neidentificate', description: 'Compararea listelor publicate cu repertoriul și pregătirea dosarelor de revendicare.'},
    ]} />,
  },
  [membersPath]: {
    title: 'Spațiul artiștilor',
    description: 'Acces gratuit la documente, propuneri și informații despre drepturi, separat de studioul labelurilor.',
    body: <WorkspaceOverview isStudio={false} />,
  },
  [assembliesPath]: {
    title: 'Adunări generale',
    description: 'Înțelege ce decid membrii și pregătește-te să participi. Nu avem o dată confirmată pentru o adunare viitoare.',
    body: <>
      <SummaryList title="Pe scurt: politica UPFR din 2026" rows={[
        {label: 'Cine decide regulile', description: 'Membrii aprobă politica de repartizare. Documentul de mai jos a fost aprobat la 27 aprilie 2026.'},
        {label: 'Cum intră YouTube în calcul', description: 'Pentru sursele relevante, UPFR ia în calcul vizualizările și venitul net din rapoartele trimestriale ale producătorilor.'},
        {label: 'Ce poți face înaintea unei adunări', description: 'Verifică convocatorul, statutul societății și regulile ei de participare. Votezi direct sau alegi tu un mandatar; Quorum nu preia mandate.'},
      ]} />
      <Button label="Deschide documentul UPFR (PDF)" href={upfrPolicy} target="_blank" rel="noopener noreferrer" />
    </>,
  },
  [proposalsPath]: {
    title: 'Propuneri ale artiștilor',
    description: 'Exprimă-ți susținerea pentru idei pe care membrii le pot discuta înaintea unei adunări generale.',
    body: <Proposal />,
  },
  [royaltiesPath]: {
    title: 'Drepturi și plăți',
    description: 'Vezi ce a fost plătit și ce este încă în așteptare atunci când există extrase și date de monitorizare.',
    body: <>
      <Banner status="info" title="Nu sunt conectate extrase sau date de monitorizare"
        description="O estimare de câștig nu înseamnă o sumă confirmată de societate." />
      <SummaryList title="Societăți urmărite" rows={[
        {label: 'UCMR-ADA', description: 'Drepturi de autor pentru muzică.'},
        {label: 'CREDIDAM', description: 'Drepturi conexe pentru artiști interpreți.'},
        {label: 'UPFR', description: 'Drepturi conexe pentru producătorii de fonograme.'},
      ]} />
    </>,
  },
};

export function QuorumContent({workspace, pathname}: {workspace: QuorumWorkspace; pathname: string}) {
  const pageRef = usePageEntrance(pathname);
  const home = workspace === 'labels' ? labelsPath : membersPath;
  const {title, description, body} = pages[pathname as keyof typeof pages] ?? pages[home];

  return (
    <VStack ref={pageRef} gap={6}>
      <VStack gap={2} width="100%" maxWidth={680}>
        <Text type="label" color="accent">
          {workspace === 'labels' ? 'Quorum Studio · Prototip pentru labeluri' : 'Quorum · Acces gratuit pentru artiști'}
        </Text>
        <Heading level={1} type="display-2" textWrap="balance">{title}</Heading>
        <Text as="p" color="secondary" size="lg">{description}</Text>
      </VStack>
      {body}
    </VStack>
  );
}
