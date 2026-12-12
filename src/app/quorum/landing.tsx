import {AppShell} from '@astryxdesign/core/AppShell';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Center} from '@astryxdesign/core/Center';
import {Grid} from '@astryxdesign/core/Grid';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {TopNav, TopNavHeading, TopNavItem} from '@astryxdesign/core/TopNav';
import {signInPath} from '../../../gallery-navigation';
import {useRouteViewport} from '../../../gallery-route-viewport';
import {QuorumLogo} from './logo';
import {labelsPath, membersPath} from './navigation';

export default function QuorumLanding() {
  useRouteViewport('Quorum · Drepturi muzicale în România');

  return (
    <AppShell
      topNav={
        <TopNav
          label="Navigare Quorum"
          heading={
            <TopNavHeading
              heading="Quorum"
              headingHref="/"
              logo={<QuorumLogo />}
            />
          }
          centerContent={
            <>
              <TopNavItem label="Pentru labeluri" href={labelsPath} />
              <TopNavItem label="Pentru artiști" href={membersPath} />
            </>
          }
          endContent={<Button label="Intră în cont" size="sm" href={signInPath} />}
        />
      }>
      <Center axis="horizontal">
        <VStack width="100%" maxWidth={1200} paddingInline={6} paddingBlock={10} gap={10}>
          <VStack width="100%" maxWidth={680} gap={4} hAlign="start">
            <Text type="label" color="accent">Quorum · Drepturi muzicale în România</Text>
            <Heading level={1} type="display-1" textWrap="balance">
              Fiecare ascultare contează.
            </Heading>
            <Text as="p" size="lg" color="secondary">
              Mai puțină muncă la raportarea UPFR, mai puține utilizări trecute cu vederea
              și un loc în care artiștii își pot face vocea auzită.
            </Text>
            <HStack gap={2} wrap="wrap">
              <Button label="Deschide studioul" variant="primary" size="lg" href={labelsPath} />
              <Button label="Intră în spațiul artiștilor" size="lg" href={membersPath} />
            </HStack>
          </VStack>
          <Grid columns={{minWidth: 240, max: 2, repeat: 'fit'}} gap={4} width="100%">
            <Card padding={6}>
              <VStack gap={2} hAlign="start">
                <Icon icon="upload" size="lg" />
                <Heading level={2}>Studio pentru labeluri</Heading>
                <Text as="p" color="secondary">
                  Pregătești raportul trimestrial YouTube, verifici datele din catalog
                  și documentezi copiile care merită analizate.
                </Text>
                <Text type="label">Abonament propus · UPFR mai întâi</Text>
              </VStack>
            </Card>
            <Card padding={6}>
              <VStack gap={2} hAlign="start">
                <Icon icon="microphone" size="lg" />
                <Heading level={2}>Spațiul artiștilor</Heading>
                <Text as="p" color="secondary">
                  Înțelegi regulile de repartizare, urmărești drepturile și susții
                  propuneri înainte de adunările generale.
                </Text>
                <Text type="label">Acces gratuit · Separat de studio</Text>
              </VStack>
            </Card>
          </Grid>
          <Text color="secondary" type="label">Prototip · Nu trimite rapoarte sau voturi oficiale</Text>
        </VStack>
      </Center>
    </AppShell>
  );
}
