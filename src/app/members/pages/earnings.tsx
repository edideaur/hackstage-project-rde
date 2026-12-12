import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {List, ListItem} from '@astryxdesign/core/List';
import {Text} from '@astryxdesign/core/Text';
import {useEffect, useState} from 'react';
import {memberPaths} from '../navigation';
import {useMemberSession} from '../session';
import {MemberPage, SectionHeading} from '../ui';

type EarningRow = {society: string; song: string; amount: number; status?: string};

type Earnings = {
  isMock: boolean;
  connected: boolean;
  asOf: string;
  currency: string;
  total: number;
  rows: EarningRow[];
  note: string;
};

function formatMoney(value: number, currency: string) {
  return new Intl.NumberFormat('ro-RO', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
}

export default function EarningsPage() {
  const {isSignedIn} = useMemberSession();
  const [earnings, setEarnings] = useState<Earnings | null>(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/earnings', {credentials: 'same-origin', cache: 'no-store'})
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message ?? 'Estimarea nu a putut fi încărcată.');
        return data as Earnings;
      })
      .then(data => {
        if (active) setEarnings(data);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Estimarea nu a putut fi încărcată.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isSignedIn]);

  return (
    <MemberPage
      eyebrow="Drepturi și plăți"
      title="Cât ai câștigat și nu ți s-a plătit încă."
      description="Estimările vin din datele de monitorizare și din rapoartele publice. Sunt un punct de plecare pentru discuția cu societatea, nu o sumă confirmată.">
      {!isSignedIn ? (
        <EmptyState
          headingLevel={2}
          icon="clock"
          title="Intră în cont ca să vezi estimarea"
          description="Estimarea este legată de membru și de piesele tale. Nu o afișăm public."
          actions={<Button label="Intră în cont" href={memberPaths.join} />}
        />
      ) : isLoading ? (
        <Text color="secondary">Se încarcă estimarea…</Text>
      ) : error ? (
        <Banner status="error" title={error} />
      ) : earnings ? (
        <>
          <Banner
            status={earnings.isMock ? 'warning' : 'info'}
            title={earnings.isMock ? 'Date demonstrative' : 'Conectat la motorul de urmărire'}
            description={earnings.note}
          />

          <Grid columns={{minWidth: 140, max: 3, repeat: 'fit'}} gap={4} width="100%">
            <Card padding={4}>
              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">Total estimat</Text>
                <Text size="xl" weight="semibold" hasTabularNumbers>{formatMoney(earnings.total, earnings.currency)}</Text>
                <Text type="label" color="secondary">înainte de regularizare</Text>
              </VStack>
            </Card>
            <Card padding={4}>
              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">Societăți</Text>
                <Text size="xl" weight="semibold" hasTabularNumbers>{new Set(earnings.rows.map(row => row.society)).size}</Text>
                <Text type="label" color="secondary">cu sume în lucru</Text>
              </VStack>
            </Card>
            <Card padding={4}>
              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">Ultima actualizare</Text>
                <Text size="lg" weight="semibold">{formatDate(earnings.asOf)}</Text>
                <Badge label={earnings.isMock ? 'Demonstrativ' : 'Motor conectat'} variant={earnings.isMock ? 'warning' : 'success'} />
              </VStack>
            </Card>
          </Grid>

          <VStack gap={3} width="100%">
            <SectionHeading
              title="Pe societate și piesă"
              description="Cifrele estimative sunt separate pe sursă, ca să vezi de unde vine diferența."
            />
            {earnings.rows.length > 0 ? (
              <List hasDividers>
                {earnings.rows.map(row => (
                  <ListItem
                    key={`${row.society}-${row.song}`}
                    label={<Text weight="medium">{row.song} · {row.society}</Text>}
                    description={<Text color="secondary">Estimat din utilizări raportate și monitorizate</Text>}
                    endContent={
                      <HStack gap={2} vAlign="center">
                        <Text weight="semibold">{formatMoney(row.amount, earnings.currency)}</Text>
                        <Badge label="Estimare" variant="neutral" />
                      </HStack>
                    }
                  />
                ))}
              </List>
            ) : (
              <Text color="secondary">Nu există sume în lucru pentru piesele tale.</Text>
            )}
          </VStack>

          <Card padding={6} variant="muted">
            <VStack gap={2} hAlign="start">
              <Text type="label" color="accent">Cum se calculează</Text>
              <Text as="p">
                Estimarea combină utilizările monitorizate cu datele raportate și aplică regulile de repartizare
                publicate de fiecare societate. Nu include sume neidentificate și nu garantează plata.
              </Text>
              <Text type="label" color="secondary">
                Datele de câștig nu sunt copiate în baza de date Quorum; sunt cerute motorului la fiecare vizualizare.
              </Text>
            </VStack>
          </Card>
        </>
      ) : null}
    </MemberPage>
  );
}
