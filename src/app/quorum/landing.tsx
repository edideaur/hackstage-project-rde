import {AppShell} from '@astryxdesign/core/AppShell';
import {Button} from '@astryxdesign/core/Button';
import {Center} from '@astryxdesign/core/Center';
import {ClickableCard} from '@astryxdesign/core/ClickableCard';
import {Grid} from '@astryxdesign/core/Grid';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {TopNav, TopNavHeading, TopNavItem} from '@astryxdesign/core/TopNav';
import {useMediaQuery} from '@astryxdesign/core/hooks';
import {signInPath} from '../../../gallery-navigation';
import {useRouteViewport} from '../../../gallery-route-viewport';
import {radioPath} from '../../shared/radio';
import {usePageEntrance} from '../use-page-entrance';
import {InteractiveLogo} from './interactive-logo';
import {QuorumLogo} from './logo';
import {labelsPath, membersPath} from './navigation';

const spaces = [
  {
    title: 'Studio pentru labeluri',
    path: labelsPath,
    icon: 'upload',
    description: 'Pregătești raportul trimestrial YouTube, verifici datele din catalog și documentezi copiile care merită analizate.',
    access: 'Abonament propus · UPFR mai întâi',
  },
  {
    title: 'Spațiul artiștilor',
    path: membersPath,
    icon: 'microphone',
    description: 'Înțelegi regulile de repartizare, urmărești drepturile și susții propuneri înainte de adunările generale.',
    access: 'Acces gratuit · Separat de studio',
  },
] as const;

export default function QuorumLanding() {
  useRouteViewport('Quorum · Drepturi muzicale în România');
  const pageRef = usePageEntrance('mount', 'landing');
  const motion = useMediaQuery('(prefers-reduced-motion: no-preference)');
  const compact = useMediaQuery('(max-width: 30rem)');

  return (
    <AppShell
      data-quorum-landing=""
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
          endContent={
            <Button label="Intră în cont" size="sm" href={signInPath}
              endContent={!compact && <Icon className="quorum-arrow" icon="arrowUp" size="sm" style={{rotate: '45deg'}} />} />
          }
        />
      }>
      <Center axis="horizontal">
        <VStack ref={pageRef} width="100%" maxWidth={1200} paddingInline={6} paddingBlock={10} gap={10} hAlign="center">
          <VStack width="100%" hAlign="center" gap={8} paddingBlock={5}>
            <InteractiveLogo motion={motion} />
            <VStack data-entrance-group="" gap={4} hAlign="center">
              <Heading level={1} type="display-1" weight="medium" textWrap="balance" justify="center"
                style={{letterSpacing: '-0.02em'}}>
                Fiecare ascultare<br />
                contează
              </Heading>
              <VStack maxWidth={640}>
                <Text as="p" size="lg" color="secondary" justify="center" textWrap="balance"
                  style={{fontSize: 'clamp(1rem, 1.45vw, 1.25rem)', lineHeight: 1.5}}>
                  Quorum ajută labelurile să pregătească rapoartele UPFR, iar artiștii
                  să își urmărească drepturile și să participe la decizii
                </Text>
              </VStack>
            </VStack>
            <HStack data-entrance="" gap={3} wrap="wrap" hAlign="center" width="100%">
              <Button label="Deschide studioul" variant="primary" size="lg" href={labelsPath} width={compact ? '100%' : undefined}
                endContent={<Icon className="quorum-arrow" icon="arrowUp" size="sm" style={{rotate: '90deg'}} />} />
              <Button label="Spațiul artiștilor" size="lg" href={membersPath} width={compact ? '100%' : undefined} />
              <Button label="Detectare radio live" size="lg" href={radioPath} width={compact ? '100%' : undefined} />
            </HStack>
          </VStack>
          <Grid data-entrance-group="" columns={{minWidth: 340, max: 2, repeat: 'fit'}} gap={5} width="100%" maxWidth={1040}>
            {spaces.map(space => (
              <ClickableCard key={space.path} label={space.title} href={space.path} padding={6}>
                <VStack gap={4}>
                  <HStack vAlign="center" hAlign="between">
                    <Icon icon={space.icon} size="sm" color="secondary" />
                    <Icon className="quorum-arrow" icon="arrowUp" color="secondary" size="sm" style={{rotate: '45deg'}} />
                  </HStack>
                  <VStack gap={2}>
                    <Heading level={2} weight="semibold">{space.title}</Heading>
                    <Text as="p" size="lg" color="secondary">{space.description}</Text>
                  </VStack>
                  <Text type="label">{space.access}</Text>
                </VStack>
              </ClickableCard>
            ))}
          </Grid>
          <Text data-entrance="" color="secondary" type="supporting" justify="center">
            Prototip · Nu trimite rapoarte sau voturi oficiale
          </Text>
        </VStack>
      </Center>
    </AppShell>
  );
}
