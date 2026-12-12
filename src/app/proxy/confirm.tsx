import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {List, ListItem} from '@astryxdesign/core/List';
import {Heading, Text} from '@astryxdesign/core/Text';
import {useEffect, useState} from 'react';
import {proxyConfirmPath} from '../quorum/navigation';
import {usePageEntrance} from '../use-page-entrance';

type ConfirmationInfo = {
  assemblyTitle: string;
  assemblyDate: string;
  societyName: string;
  holderName: string;
  expiresAt: string;
};

function formatDateTime(value: string) {
  if (!value) return 'data adunării';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'data adunării';
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function tokenFromLocation() {
  if (typeof window === 'undefined') return '';
  return new URLSearchParams(window.location.search).get('token') ?? '';
}

export default function ProxyConfirmPage() {
  const pageRef = usePageEntrance();
  const [token] = useState(tokenFromLocation);
  const [info, setInfo] = useState<ConfirmationInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmedAt, setConfirmedAt] = useState('');

  useEffect(() => {
    if (!token) {
      setError('Linkul de confirmare nu conține un token. Cere membrului un link nou.');
      setIsLoading(false);
      return;
    }
    let active = true;
    fetch(`/api/proxy/confirm?token=${encodeURIComponent(token)}`, {cache: 'no-store'})
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message ?? 'Linkul nu a putut fi verificat.');
        return data as {confirmation: ConfirmationInfo};
      })
      .then(data => {
        if (active) setInfo(data.confirmation);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Linkul nu a putut fi verificat.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  async function confirm() {
    setError('');
    setIsSubmitting(true);
    try {
      const response = await fetch('/api/proxy/confirm', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({token}),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Confirmarea nu a putut fi înregistrată.');
      setConfirmedAt(data.confirmedAt ?? new Date().toISOString());
      if (data.confirmation) setInfo(data.confirmation);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Confirmarea nu a putut fi înregistrată.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <VStack
      width="100%"
      minHeight="100vh"
      padding={6}
      gap={6}
      hAlign="center">
      <VStack ref={pageRef} width="100%" maxWidth={720} gap={6} hAlign="start">
        <VStack gap={2} hAlign="start">
          <Text type="label" color="accent">Quorum · Confirmare mandatar</Text>
          <Heading level={1} type="display-2" textWrap="balance">
            Confirmă că ești mandatar pentru această adunare.
          </Heading>
          <Text as="p" color="secondary" size="lg">
            Confirmarea este o declarație a ta, ca mandatar. Nu ai nevoie de cont și nu încarci
            nicio procura semnată aici.
          </Text>
        </VStack>

        {error && <Banner status="error" title={error} role="alert" />}

        {isLoading ? (
          <Text color="secondary" role="status">Se verifică linkul…</Text>
        ) : confirmedAt ? (
          <Card padding={6}>
            <VStack gap={3} hAlign="start">
              <Banner
                status="success"
                title="Ai confirmat că ești mandatar"
                description={`Confirmarea a fost înregistrată la ${formatDateTime(confirmedAt)}. Membrul vede starea „confirmată de mandatar”. Quorum nu a primit procura semnată.`}
              />
              <Text as="p" color="secondary">
                Confirmarea nu poate fi repetată cu același link. Dacă a fost o greșeală, spune-i
                membrului; Quorum nu poate anula sau verifica identitatea mandatarului.
              </Text>
            </VStack>
          </Card>
        ) : info ? (
          <Card padding={6}>
            <VStack gap={4} hAlign="start" width="100%">
              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">Ce confirmi</Text>
                <Text size="lg" weight="semibold">{info.assemblyTitle}</Text>
                <Text color="secondary">
                  {info.societyName} · {formatDateTime(info.assemblyDate)}
                </Text>
              </VStack>

              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">Numele folosit de membru pentru tine</Text>
                <Text>{info.holderName}. Acesta este numele de afișare pe care membrul l-a scris în Quorum; nu îl verificăm.</Text>
              </VStack>

              <VStack gap={1} hAlign="start">
                <Text weight="medium">Ce se întâmplă când apeși „Confirm că sunt mandatar”</Text>
                <List listStyle="decimal">
                  <ListItem label="Quorum înregistrează o singură confirmare, legată de această procură pregătită." />
                  <ListItem label="Membrul vede că ai confirmat, până la termenul procurii." />
                  <ListItem label="Linkul nu mai poate fi folosit a doua oară." />
                </List>
              </VStack>

              <Card padding={4} variant="muted">
                <VStack gap={1} hAlign="start">
                  <Text type="label" color="accent">Ce nu face Quorum</Text>
                  <Text as="p" color="secondary">
                    Quorum nu primește, nu păstrează, nu transmite și nu verifică procura semnată.
                    Nu este mandatar și nu devine intermediar între tine și membru. Confirmarea ta
                    este autodeclarată: Quorum nu îți verifică identitatea și nu confirmă că ai
                    primit originalul semnat.
                  </Text>
                  <Text type="label" color="secondary">
                    Termenul pentru această confirmare: {formatDateTime(info.expiresAt)}.
                  </Text>
                </VStack>
              </Card>

              <HStack gap={2} wrap="wrap" vAlign="center">
                <Button
                  label={isSubmitting ? 'Se înregistrează…' : 'Confirm că sunt mandatar'}
                  variant="primary"
                  isLoading={isSubmitting}
                  isDisabled={isSubmitting}
                  onClick={() => void confirm()}
                />
                <Button
                  label="Cum protejăm datele"
                  variant="secondary"
                  href="/members/privacy"
                />
              </HStack>
            </VStack>
          </Card>
        ) : (
          <Card padding={6}>
            <VStack gap={3} hAlign="start">
              <Text size="lg" weight="semibold">Linkul nu mai este disponibil</Text>
              <Text as="p" color="secondary">
                Cere membrului un link nou din contul său Quorum. Un link funcționează o singură
                dată și doar până la termenul procurii pentru adunare.
              </Text>
              <Button label="Deschide Quorum" href="/" />
            </VStack>
          </Card>
        )}

        <Text type="label" color="secondary">
          Pagina publică de confirmare nu cere autentificare și nu afișează date de contact ale
          membrului sau ale mandatarului. Adresa completă a paginii este {proxyConfirmPath}.
        </Text>
      </VStack>
    </VStack>
  );
}
