import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {assemblyPath} from '../navigation';
import {MemberPage, MetaRow} from '../ui';

const sampleAssembly = {
  id: 'upfr-aga-2026',
  society: 'UPFR',
  title: 'Adunarea Generală a Membrilor UPFR',
  date: '2027-03-20',
  place: 'București · locația urmează să fie confirmată',
  proxyDeadline: '2027-03-13',
  proposalDeadline: '2027-02-20',
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${value}T12:00:00`));
}

export default function AssembliesPage() {
  return (
    <MemberPage
      eyebrow="Calendarul adunărilor"
      title="Următoarea șansă să contezi."
      description="Date, loc, ordinea de zi și termenele pentru procuri și propuneri. Totul într-un singur loc, cu documentul oficial la un tap.">
      <Card padding={6}>
        <VStack gap={5} hAlign="start" width="100%">
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Badge label="Demonstrativ" variant="warning" />
            <Text type="label" color="accent">{sampleAssembly.society} · Adunare generală</Text>
          </HStack>
          <VStack gap={1} hAlign="start">
            <Text size="xl" weight="semibold">{sampleAssembly.title}</Text>
            <Text color="secondary">
              Convocatorul oficial nu a fost publicat. Datele de mai jos arată cum va arăta pagina când va exista.
            </Text>
          </VStack>
          <MetaRow items={[
            {label: 'Data', value: formatDate(sampleAssembly.date)},
            {label: 'Loc', value: sampleAssembly.place},
            {label: 'Termen procuri', value: formatDate(sampleAssembly.proxyDeadline)},
            {label: 'Termen propuneri', value: formatDate(sampleAssembly.proposalDeadline)},
          ]} />
          <HStack gap={2} wrap="wrap">
            <Button
              label="Deschide agenda explicată"
              variant="primary"
              href={assemblyPath(sampleAssembly.id)}
            />
            <Button label="Ce trebuie să aduci" href={assemblyPath(sampleAssembly.id)} />
          </HStack>
        </VStack>
      </Card>

      <VStack gap={2} hAlign="start">
        <Text type="label" color="secondary">Ce urmează</Text>
        <Text as="p" color="secondary">
          Vom adăuga aici adunările UCMR-ADA și CREDIDAM imediat ce datele sunt publice.
          Până atunci, poți citi documentele din secțiunea Societăți.
        </Text>
      </VStack>
    </MemberPage>
  );
}
