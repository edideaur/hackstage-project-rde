import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {List, ListItem} from '@astryxdesign/core/List';
import {Badge} from '@astryxdesign/core/Badge';
import {Text} from '@astryxdesign/core/Text';
import {assembliesPath, proposalsPath, societiesPath} from '../../quorum/navigation';
import {memberPaths} from '../navigation';
import {MemberPage, SectionHeading} from '../ui';

const societies = [
  {
    name: 'UPFR',
    detail: 'Producători de fonograme și videograme',
    status: 'Neconectat',
  },
  {
    name: 'UCMR-ADA',
    detail: 'Autori și compozitori',
    status: 'Neconectat',
  },
  {
    name: 'CREDIDAM',
    detail: 'Artiști interpreți și executanți',
    status: 'Neconectat',
  },
];

export default function MemberHome() {
  return (
    <MemberPage
      eyebrow="Quorum · Spațiul artiștilor"
      title="Deciziile care îți afectează drepturile, pe înțelesul tău."
      description="Vezi ce se votează, ce înseamnă pentru tine și cum poți participa. Fără cont nu citești nimic mai puțin."
      actions={
        <>
          <Button label="Vezi următoarea adunare" variant="primary" href={assembliesPath} />
          <Button label="Intră în cont" href={memberPaths.join} />
        </>
      }>
      <Banner
        status="info"
        title="Prototip pentru hackathon"
        description="Datele despre adunări sunt demonstrative până la confirmarea convocatorului oficial. Quorum nu ține voturi și nu primește procuri."
      />

      <Grid columns={{minWidth: 280, max: 2, repeat: 'fit'}} gap={5} align="start">
        <Card padding={6}>
          <VStack gap={3} hAlign="start">
            <HStack gap={2} vAlign="center">
              <Icon icon="calendar" size="lg" />
              <Badge label="Urmează" variant="info" />
            </HStack>
            <Text type="label" color="accent">UPFR · Adunare generală</Text>
            <Text size="lg" weight="semibold">Politica de repartizare 2026</Text>
            <Text as="p" color="secondary">
              Trei puncte pe ordinea de zi, explicate cu citate din documentul public.
            </Text>
            <Button label="Deschide agenda" variant="primary" href={`${assembliesPath}/upfr-aga-2026`} />
            <Text type="label" color="secondary">Dată demonstrativă · de confirmat</Text>
          </VStack>
        </Card>

        <Card padding={6}>
          <VStack gap={3} hAlign="start">
            <HStack gap={2} vAlign="center">
              <Icon icon="check" size="lg" />
              <Badge label="Se strâng susțineri" variant="neutral" />
            </HStack>
            <Text type="label" color="accent">Propunere de membru</Text>
            <Text size="lg" weight="semibold">Monitorizare independentă pe YouTube</Text>
            <Text as="p" color="secondary">
              O verificare separată a utilizărilor care nu apar în rapoarte.
            </Text>
            <Button label="Vezi propunerea" href={`${proposalsPath}/youtube-monitoring`} />
          </VStack>
        </Card>
      </Grid>

      <VStack gap={3} width="100%">
        <SectionHeading
          title="Societățile tale"
          description="Alege societățile din care faci parte ca să vezi adunările și documentele relevante."
          action={<Button label="Toate societățile" size="sm" href={societiesPath} />}
        />
        <List hasDividers>
          {societies.map(society => (
            <ListItem
              key={society.name}
              label={<Text weight="medium">{society.name}</Text>}
              description={<Text color="secondary">{society.detail}</Text>}
              endContent={<Badge label={society.status} variant="neutral" />}
            />
          ))}
        </List>
      </VStack>

      <Card padding={6} variant="muted">
        <HStack gap={6} wrap="wrap" hAlign="between" vAlign="center">
          <VStack gap={2} hAlign="start" maxWidth={560}>
            <Text type="label" color="accent">Drepturi și plăți</Text>
            <Text size="lg" weight="semibold">Cât ai câștigat și nu ți s-a plătit încă?</Text>
            <Text as="p" color="secondary">
              O estimare construită din datele de monitorizare, cu formula la vedere. Nu este o sumă confirmată de societate.
            </Text>
          </VStack>
          <Button label="Vezi estimarea" href={memberPaths.earnings} />
        </HStack>
      </Card>

      <Text color="secondary" type="label">
        Quorum nu votează în numele tău, nu primește procuri și nu trimite datele tale către societăți sau labeluri.
      </Text>
    </MemberPage>
  );
}
