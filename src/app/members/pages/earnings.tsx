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

type Earnings = {
  isMock: boolean;
  asOf: string;
  currency: string;
  items: Array<{society: string; song: string; amount: number}>;
  totalsBySociety: Array<{society: string; amount: number}>;
  total: number;
};

function formatMoney(amount: number, currency: string) {
  return new Intl.NumberFormat('ro-RO', {style: 'currency', currency, maximumFractionDigits: 0}).format(amount);
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('ro-RO', {day: 'numeric', month: 'long', year: 'numeric'}).format(date);
}

export default function EarningsPage() {
  const {isSignedIn} = useMemberSession();
  const [earnings, setEarnings] = useState<Earnings | null>(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!isSignedIn) {
      setIsLoading(false);
      return;
    }
    let active = true;
    setIsLoading(true);
    fetch('/api/earnings', {credentials: 'same-origin', cache: 'no-store'})
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message ?? 'Estimările nu au putut fi încărcate.');
        return data as Earnings;
      })
      .then(data => {
        if (active) setEarnings(data);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Estimările nu au putut fi încărcate.');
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
      description="Estimările vin din datele de monitorizare și din rapoartele publice. Sunt un punct de plecare pentru discuția cu societatea, estimare, nu sumă confirmată.">
      {!isSignedIn && (
        <EmptyState
          headingLevel={2}
          icon="check"
          title="Intră în cont ca să vezi estimările"
          description="Sumele sunt personale și se încarcă doar după ce intri în cont."
          actions={<Button label="Intră în cont" variant="primary" href={memberPaths.join} />}
        />
      )}

      {isSignedIn && error && <Banner status="error" title={error} />}
      {isSignedIn && isLoading && <Text color="secondary">Se încarcă estimările…</Text>}

      {earnings?.isMock && (
        <Banner
          status="info"
          title="Date demonstrative (Mock)"
          description="Motorul de urmărire nu este conectat, deci cifrele sunt inventate pentru demonstrație. Nu sunt bani confirmați și nu se salvează în baza de date Quorum."
        />
      )}

      {earnings && (
        <>
          <Grid columns={{minWidth: 220, max: 3, repeat: 'fit'}} gap={4}>
            <Card padding={5}>
              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">Total estimat</Text>
                <Text size="3xl" weight="semibold">{formatMoney(earnings.total, earnings.currency)}</Text>
                <Text type="label" color="secondary">estimare, nu sumă confirmată</Text>
              </VStack>
            </Card>
            <Card padding={5}>
              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">Societăți</Text>
                <Text size="3xl" weight="semibold">{earnings.totalsBySociety.length}</Text>
                <Text type="label" color="secondary">cu sume în lucru</Text>
              </VStack>
            </Card>
            <Card padding={5}>
              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">La data de</Text>
                <Text size="lg" weight="semibold">{formatDate(earnings.asOf)}</Text>
                {earnings.isMock && <Badge label="Mock" variant="warning" />}
              </VStack>
            </Card>
          </Grid>

          <VStack gap={3} width="100%">
            <SectionHeading
              title="Pe societate"
              description="Sumele sunt separate pe sursă, ca să vezi de unde vine diferența."
            />
            <List hasDividers>
              {earnings.totalsBySociety.map(row => (
                <ListItem
                  key={row.society}
                  label={<Text weight="medium">{row.society}</Text>}
                  endContent={
                    <HStack gap={2} vAlign="center">
                      <Text weight="semibold">{formatMoney(row.amount, earnings.currency)}</Text>
                      <Badge label="Estimare" variant="neutral" />
                    </HStack>
                  }
                />
              ))}
            </List>
          </VStack>

          <VStack gap={3} width="100%">
            <SectionHeading title="Pe piesă" />
            {earnings.items.length === 0 ? (
              <Text color="secondary">Nu avem încă utilizări estimate pentru piesele tale.</Text>
            ) : (
              <List hasDividers>
                {earnings.items.map(row => (
                  <ListItem
                    key={`${row.society}-${row.song}`}
                    label={<Text weight="medium">{row.song}</Text>}
                    description={<Text color="secondary">{row.society}</Text>}
                    endContent={
                      <HStack gap={2} vAlign="center">
                        <Text weight="semibold">{formatMoney(row.amount, earnings.currency)}</Text>
                        <Badge label="Estimare" variant="neutral" />
                      </HStack>
                    }
                  />
                ))}
              </List>
            )}
          </VStack>
        </>
      )}

      <Card padding={5} variant="muted">
        <VStack gap={2} hAlign="start">
          <Text type="label" color="accent" id="cum-se-calculeaza">Cum se calculează</Text>
          <Text as="p">
            Estimările vin de la motorul de urmărire, care numără utilizările publice ale pieselor
            tale (de exemplu vizualizări pe YouTube) și le aplică regulile din documentele publice
            ale societăților. Quorum citește cifrele în momentul în care deschizi pagina și nu le
            salvează. Suma reală o stabilește societatea la repartizare și poate fi diferită.
          </Text>
        </VStack>
      </Card>
    </MemberPage>
  );
}
