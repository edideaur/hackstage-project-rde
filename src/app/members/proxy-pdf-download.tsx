import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput';
import {VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {useState} from 'react';
import {useCopy} from '../i18n/provider';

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
  const copy = useCopy();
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
        throw new Error(data.message ?? copy.t('proxy.pdfDownloadError'));
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] ?? 'proxy.pdf';
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setDone(copy.t(keepCopy ? 'proxy.pdfDoneKept' : 'proxy.pdfDoneNoCopy'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.t('proxy.pdfDownloadError'));
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <VStack gap={3} hAlign="start" width="100%">
      <Text type="label" color="accent">{copy.t('proxy.pdfLabel')}</Text>
      <Text color="secondary">{copy.t('proxy.pdfBody', {society})}</Text>
      <VStack gap={1} hAlign="start">
        <Text>{copy.t('proxy.pdfStep1')}</Text>
        <Text>{copy.t('proxy.pdfStep2')}</Text>
        <Text>{proxyDeadline
          ? copy.t('proxy.pdfStep3')
          : copy.t('proxy.pdfStep3')}</Text>
        <Text>{copy.t('proxy.pdfStep4')}</Text>
        <Text type="label" color="secondary">{copy.t('proxy.pdfCopyNotice')}</Text>
      </VStack>
      {error && <Banner status="error" title={error} />}
      {done && <Banner status="success" title={done} />}
      <CheckboxInput
        label={copy.t('proxy.pdfKeep')}
        value={keepCopy}
        onChange={setKeepCopy}
      />
      <Button
        label={copy.t(isLoading ? 'proxy.pdfGenerating' : 'proxy.pdfDownload')}
        variant="secondary"
        isDisabled={isLoading || holderName.trim().length < 2}
        onClick={() => void download()}
      />
    </VStack>
  );
}
