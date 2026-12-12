import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {proposalPath} from '../navigation';
import {MemberPage} from '../ui';

export default function ProposalsPage() {
  return (
    <MemberPage
      eyebrow="Propuneri ale membrilor"
      title="Idei care pot ajunge pe ordinea de zi."
      description="Susținerea este publică doar ca număr. Numele tău apare doar dacă alegi asta. Quorum nu trimite propunerea societății în locul tău.">
      <Card padding={6}>
        <VStack gap={4} hAlign="start">
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Icon icon="check" size="lg" />
            <Badge label="Se strâng susțineri" variant="info" />
            <Badge label="Prag de confirmat" variant="neutral" />
          </HStack>
          <Text size="xl" weight="semibold">Adoptă monitorizarea independentă pe YouTube</Text>
          <Text as="p" color="secondary">
            Cerem societății să verifice independent utilizările YouTube care nu apar în rapoartele
            trimestriale ale producătorilor, înainte să împartă sumele.
          </Text>
          <HStack gap={6} wrap="wrap">
            <VStack gap={0} hAlign="start">
              <Text size="2xl" weight="semibold">0</Text>
              <Text type="label" color="secondary">susțineri înregistrate</Text>
            </VStack>
            <VStack gap={0} hAlign="start">
              <Text size="2xl" weight="semibold">?</Text>
              <Text type="label" color="secondary">prag statutory</Text>
            </VStack>
          </HStack>
          <HStack gap={2} wrap="wrap">
            <Button label="Citește și susține" variant="primary" href={proposalPath('youtube-monitoring')} />
            <Button label="Cum funcționează" href={proposalPath('youtube-monitoring')} />
          </HStack>
        </VStack>
      </Card>
      <Text color="secondary" type="label">
        O propunere este o idee a membrilor, nu un vot în adunarea generală. Pragul și procedura diferă de la o societate la alta.
      </Text>
    </MemberPage>
  );
}
