import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {assembliesPath, upfrPolicy} from '../../quorum/navigation';
import {MemberPage, MetaRow} from '../ui';

const agenda = [
  {
    order: 1,
    title: 'YouTube devine singura sursă digitală luată în calcul',
    summary: 'Politica limitează sursele digitale folosite la repartizare exclusiv la YouTube.',
    impact: 'Dacă înregistrările tale circulă pe alte platforme, acele utilizări nu intră în calcul prin această politică.',
    quote: 'Sursele digitale luate în considerare în cadrul procesului de repartiție se limitează exclusiv la YouTube.',
    page: 11,
  },
  {
    order: 2,
    title: 'Producătorii raportează trimestrial venituri și vizualizări',
    summary: 'Raportul YouTube trebuie depus în 45 de zile de la încheierea trimestrului, cu declarație pe propria răspundere.',
    impact: 'Dacă ești producător, datele din raport decid cât primești. Dacă ești interpret sau autor, ele influențează baza din care se calculează drepturile conexe.',
    quote: 'Termenul de comunicare al acestor rapoarte este de 45 de zile de la încheierea trimestrului.',
    page: 12,
  },
  {
    order: 3,
    title: '57,13% din copia privată urmează influența YouTube',
    summary: 'Peste jumătate din suma pentru copie privată se împarte după punctajul YouTube, nu doar după radio și TV.',
    impact: 'Pentru un artist tânăr, ale cărui piese se ascultă mult pe YouTube și puțin la radio, ponderea poate conta mai mult decât înainte.',
    quote: '57,13% se repartizează conform influenței ascultării fonogramelor din sursa YouTube.',
    page: 13,
  },
];

export default function AssemblyDetailPage({id}: {id: string}) {
  return (
    <MemberPage
      eyebrow="UPFR · Adunare generală"
      title="Politica de repartizare 2026, pe puncte."
      description="Fiecare punct are un rezumat, ce înseamnă pentru tine și citatul din documentul public. Verifică sursa înainte să decizi."
      backHref={assembliesPath}
      backLabel="Toate adunările"
      actions={
        <Button
          label="Deschide documentul UPFR (PDF)"
          href={upfrPolicy}
          target="_blank"
          rel="noopener noreferrer"
        />
      }>
      <Banner
        status="warning"
        title="Agendă demonstrativă"
        description="Punctele sunt extrase din politica publică UPFR 2026, dar nu reprezintă încă o convocare oficială. Data adunării este de confirmat."
      />

      <Card padding={5} variant="muted">
        <MetaRow items={[
          {label: 'Societate', value: 'UPFR'},
          {label: 'Document sursă', value: 'Politica Generală de Repartiție 2026'},
          {label: 'Stare', value: `Agendă demonstrativă · ${id}`},
        ]} />
      </Card>

      <VStack gap={4} width="100%">
        {agenda.map(item => (
          <Card key={item.order} padding={6}>
            <VStack gap={4} hAlign="start">
              <HStack gap={2} vAlign="center" wrap="wrap">
                <Badge label={`Punctul ${item.order}`} variant="neutral" />
                <Badge label="Rezumat verificat" variant="success" />
              </HStack>
              <Text size="lg" weight="semibold">{item.title}</Text>
              <Text as="p">{item.summary}</Text>
              <VStack gap={1} hAlign="start">
                <Text type="label" color="accent">Ce înseamnă pentru tine</Text>
                <Text as="p" color="secondary">{item.impact}</Text>
              </VStack>
              <Card padding={4} variant="muted">
                <VStack gap={2} hAlign="start">
                  <HStack gap={2} vAlign="center">
                    <Icon icon="info" size="sm" />
                    <Text type="label" color="secondary">Citat din document · pagina {item.page}</Text>
                  </HStack>
                  <Text as="p">„{item.quote}”</Text>
                  <Button
                    label={`Vezi pagina ${item.page} în PDF`}
                    size="sm"
                    href={`${upfrPolicy}#page=${item.page}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  />
                </VStack>
              </Card>
              <Text type="label" color="secondary">
                Votul intenționat și ghidul de print se activează în pasul următor al prototipului.
              </Text>
            </VStack>
          </Card>
        ))}
      </VStack>
    </MemberPage>
  );
}
