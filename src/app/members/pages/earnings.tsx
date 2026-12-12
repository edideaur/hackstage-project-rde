import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {List, ListItem} from '@astryxdesign/core/List';
import {Text} from '@astryxdesign/core/Text';
import {MemberPage, SectionHeading} from '../ui';

const rows = [
  {society: 'UPFR', song: 'Piesa demonstrativă', amount: '1.240 lei', status: 'Estimare'},
  {society: 'UCMR-ADA', song: 'Piesa demonstrativă', amount: '860 lei', status: 'Estimare'},
  {society: 'CREDIDAM', song: 'Piesa demonstrativă', amount: '410 lei', status: 'Estimare'},
];

export default function EarningsPage() {
  return (
    <MemberPage
      eyebrow="Drepturi și plăți"
      title="Cât ai câștigat și nu ți s-a plătit încă."
      description="Estimările vin din datele de monitorizare și din rapoartele publice. Sunt un punct de plecare pentru discuția cu societatea, nu o sumă confirmată.">
      <Banner
        status="info"
        title="Date demonstrative"
        description="Cardul folosește date mock până la conectarea API-ului motorului de urmărire. Nu sunt bani confirmați și nu se salvează în baza de date Quorum."
      />

      <Grid columns={{minWidth: 220, max: 3, repeat: 'fit'}} gap={4}>
        <Card padding={5}>
          <VStack gap={1} hAlign="start">
            <Text type="label" color="secondary">Total estimat</Text>
            <Text size="3xl" weight="semibold">2.510 lei</Text>
            <Text type="label" color="secondary">înainte de regularizare</Text>
          </VStack>
        </Card>
        <Card padding={5}>
          <VStack gap={1} hAlign="start">
            <Text type="label" color="secondary">Societăți</Text>
            <Text size="3xl" weight="semibold">3</Text>
            <Text type="label" color="secondary">cu sume în lucru</Text>
          </VStack>
        </Card>
        <Card padding={5}>
          <VStack gap={1} hAlign="start">
            <Text type="label" color="secondary">Ultima actualizare</Text>
            <Text size="lg" weight="semibold">12 dec. 2026</Text>
            <Badge label="Mock" variant="warning" />
          </VStack>
        </Card>
      </Grid>

      <VStack gap={3} width="100%">
        <SectionHeading
          title="Pe societate și piesă"
          description="Cifrele estimative sunt separate pe sursă, ca să vezi de unde vine diferența."
        />
        <List hasDividers>
          {rows.map(row => (
            <ListItem
              key={row.society}
              label={<Text weight="medium">{row.song} · {row.society}</Text>}
              description={<Text color="secondary">Estimat din utilizări raportate și monitorizate</Text>}
              endContent={<HStack gap={2} vAlign="center"><Text weight="semibold">{row.amount}</Text><Badge label={row.status} variant="neutral" /></HStack>}
            />
          ))}
        </List>
      </VStack>
    </MemberPage>
  );
}
