import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {proposalsPath, upfrPolicy} from '../../quorum/navigation';
import {MemberPage} from '../ui';

export default function ProposalDetailPage({id}: {id: string}) {
  return (
    <MemberPage
      eyebrow="Propunere · UPFR"
      title="Adoptă monitorizarea independentă pe YouTube"
      description="O propunere simplă: înainte de repartizare, o parte independentă verifică dacă rapoartele YouTube acoperă toate utilizările relevante."
      backHref={proposalsPath}
      backLabel="Toate propunerile">
      <Banner
        status="info"
        title="Prototip"
        description="Susținerile se înregistrează în prototip, dar propunerea nu este trimisă societății. Pragul statutory este de confirmat."
      />

      <Card padding={6}>
        <VStack gap={5} hAlign="start">
          <HStack gap={2} wrap="wrap">
            <Badge label="Se strâng susțineri" variant="info" />
            <Badge label="Monitorizare" variant="neutral" />
          </HStack>
          <VStack gap={2} hAlign="start">
            <Text type="label" color="accent">De ce</Text>
            <Text as="p">
              Politica UPFR folosește veniturile nete și vizualizările YouTube raportate de producători.
              Dacă o parte din utilizări lipsește din raport, suma împărțită nu reflectă ascultările reale.
              O verificare independentă ar face diferența vizibilă înainte de împărțire.
            </Text>
          </VStack>
          <VStack gap={2} hAlign="start">
            <Text type="label" color="accent">Ce cerem</Text>
            <Text as="p">
              Ca adunarea generală să aprobe un mecanism de verificare independentă a rapoartelor YouTube,
              cu metodologie publică și rezultate verificabile de membri.
            </Text>
          </VStack>
          <VStack gap={2} hAlign="start">
            <Text type="label" color="accent">Surse</Text>
            <Button
              label="Politica de repartizare UPFR 2026 (PDF)"
              size="sm"
              href={upfrPolicy}
              target="_blank"
              rel="noopener noreferrer"
            />
          </VStack>
          <HStack gap={6} wrap="wrap">
            <VStack gap={0} hAlign="start">
              <Text size="2xl" weight="semibold">0</Text>
              <Text type="label" color="secondary">susțineri</Text>
            </VStack>
            <VStack gap={0} hAlign="start">
              <Text size="2xl" weight="semibold">?</Text>
              <Text type="label" color="secondary">prag de confirmat</Text>
            </VStack>
          </HStack>
          <Text type="label" color="secondary">Identificator prototip: {id}</Text>
          <Text type="label" color="secondary">
            Butonul de susținere se activează în pasul următor al prototipului.
          </Text>
        </VStack>
      </Card>
    </MemberPage>
  );
}
