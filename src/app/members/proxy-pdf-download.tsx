import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput';
import {VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {useState} from 'react';
import {proxyCopyNotice, proxyInstructionSteps} from '../../shared/proxy-instructions';

function deadlineLabel(value: string | null) {
  if (!value) return null;
  return new Intl.DateTimeFormat('ro-RO', {day: 'numeric', month: 'long', year: 'numeric'}).format(new Date(value));
}

export function ProxyPdfDownload({
  assemblyId,
  society,
  holderName,
  instructions,
  proxyDeadline,
}: {
  assemblyId: string;
  society: string;
  holderName: string;
  instructions: Record<string, string>;
  proxyDeadline: string | null;
}) {
  const [keepCopy, setKeepCopy] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  async function download() {
    setError('');
    setDone('');
    setIsLoading(true);
    try {
      const response = await fetch('/api/member/proxy/pdf', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({assemblyId, society, holderName, instructions, keepCopy}),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message ?? 'Procura nu a putut fi generată.');
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] ?? 'procura.pdf';
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setDone(keepCopy
        ? 'Procura a fost descărcată. Am păstrat și o copie nesemnată, fără semnătură.'
        : 'Procura a fost descărcată. Quorum nu a păstrat nimic din ea.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Procura nu a putut fi generată.');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <VStack gap={3} hAlign="start" width="100%">
      <Text type="label" color="accent">Procura ta, gata de printat</Text>
      <Text color="secondary">
        Modelul este orientativ: verifică formularul oficial al societății {society} înainte să îl trimiți.
      </Text>
      <VStack gap={1} hAlign="start">
        {proxyInstructionSteps(deadlineLabel(proxyDeadline)).map((step, index) => (
          <Text key={step}>{index + 1}. {step}</Text>
        ))}
        <Text type="label" color="secondary">{proxyCopyNotice}</Text>
      </VStack>
      {error && <Banner status="error" title={error} />}
      {done && <Banner status="success" title={done} />}
      <CheckboxInput
        label="Păstrează în contul meu o copie nesemnată a instrucțiunilor"
        value={keepCopy}
        onChange={setKeepCopy}
      />
      <Button
        label={isLoading ? 'Se generează…' : 'Descarcă procura (PDF)'}
        variant="secondary"
        isDisabled={isLoading || holderName.trim().length < 2}
        onClick={() => void download()}
      />
    </VStack>
  );
}
