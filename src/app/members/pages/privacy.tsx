import {Card} from '@astryxdesign/core/Card';
import {VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {membersPath} from '../../quorum/navigation';
import {MemberPage} from '../ui';

export default function PrivacyPage() {
  return (
    <MemberPage
      eyebrow="Datele tale"
      title="Ce știm și ce nu facem niciodată."
      description="Aceasta este versiunea de prototip a notei de confidențialitate. Va fi revizuită înainte de beta."
      backHref={membersPath}
      backLabel="Înapoi acasă">
      <Card padding={6}>
        <VStack gap={4} hAlign="start">
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">Ce stocăm</Text>
            <Text as="p" color="secondary">
              Numele pe care îl alegi, societățile și numerele de membru,
              intențiile de vot pe punctele de agendă, susținerile pentru propuneri și faptul că ai pregătit un formular de procură.
              În prototip nu cerem număr de telefon și nu trimitem SMS.
            </Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">Ce nu facem</Text>
            <Text as="p" color="secondary">
              Nu votăm în numele tău, nu primim și nu păstrăm procuri semnate, nu vindem date și nu trimitem
              intențiile tale de vot către societăți, labeluri sau angajatori.
            </Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">Unde stau datele</Text>
            <Text as="p" color="secondary">
              În Uniunea Europeană, pe infrastructura noastră. Doar numerele agregate și anonimizate pot fi publice.
            </Text>
          </VStack>
          <VStack gap={1} hAlign="start">
            <Text size="lg" weight="semibold">Ștergere</Text>
            <Text as="p" color="secondary">
              Îți poți șterge contul și datele personale din setări, fără să ne scrii un email.
              Contoarele anonime rămân, dar nu mai pot fi legate de tine.
            </Text>
          </VStack>
        </VStack>
      </Card>
    </MemberPage>
  );
}
