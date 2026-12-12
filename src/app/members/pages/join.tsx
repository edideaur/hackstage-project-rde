import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Step, Stepper} from '@astryxdesign/core/Stepper';
import {Text} from '@astryxdesign/core/Text';
import {membersPath, privacyPath} from '../../quorum/navigation';
import {MemberPage} from '../ui';

export default function JoinPage() {
  return (
    <MemberPage
      eyebrow="Intră în spațiul artiștilor"
      title="Un cont. Doar ale tale."
      description="Îți confirmi numărul de telefon, alegi societățile din care faci parte și vezi tot ce contează pentru tine. Datele despre intențiile de vot rămân private.">
      <Banner
        status="info"
        title="Autentificarea se activează în pasul următor"
        description="Formularul de cod prin SMS și sesiunea de membru sunt următorul ticket din plan. Până atunci, poți citi toate paginile publice fără cont."
      />

      <Card padding={6}>
        <VStack gap={6} hAlign="start">
          <Stepper activeStep={0}>
            <Step step={0} label="Telefon" description="Primești un cod o singură dată." />
            <Step step={1} label="Societăți" description="Alegi din ce societăți faci parte." />
            <Step step={2} label="Acasă" description="Vezi adunarea și propunerile relevante." />
          </Stepper>
          <VStack gap={2} hAlign="start">
            <Text size="lg" weight="semibold">Ce îți trebuie</Text>
            <Text as="p" color="secondary">
              Un număr de telefon la care primești SMS. Numărul de membru al societății este opțional la început
              și poate fi adăugat mai târziu, când vrei să îți verifici apartenența.
            </Text>
          </VStack>
          <HStack gap={2} wrap="wrap">
            <Button label="Înapoi la pagina principală" variant="primary" href={membersPath} />
            <Button label="Cum folosim datele" href={privacyPath} />
          </HStack>
        </VStack>
      </Card>
    </MemberPage>
  );
}
