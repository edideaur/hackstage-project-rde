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
import {useLayoutEffect, useRef} from 'react';
import {signInPath} from '../../../gallery-navigation';
import {useRouteViewport} from '../../../gallery-route-viewport';
import {InteractiveLogo} from './interactive-logo';
import {QuorumLogo} from './logo';
import {labelsPath, membersPath} from './navigation';

const spaces = [
  {
    title: 'Studio pentru labeluri',
    path: labelsPath,
    icon: 'upload',
    color: 'var(--color-quorum-start)',
    description: 'Pregătești raportul trimestrial YouTube, verifici datele din catalog și documentezi copiile care merită analizate.',
    access: 'Abonament propus · UPFR mai întâi',
  },
  {
    title: 'Spațiul artiștilor',
    path: membersPath,
    icon: 'microphone',
    color: 'var(--color-quorum-end)',
    description: 'Înțelegi regulile de repartizare, urmărești drepturile și susții propuneri înainte de adunările generale.',
    access: 'Acces gratuit · Separat de studio',
  },
] as const;

export default function QuorumLanding() {
  useRouteViewport('Quorum · Drepturi muzicale în România');
  const motion = useMediaQuery('(prefers-reduced-motion: no-preference)');
  const compact = useMediaQuery('(max-width: 30rem)');
  const content = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (!motion || !content.current) return;
    const styles = getComputedStyle(content.current);
    const time = styles.getPropertyValue('--duration-slow-min').trim();
    const duration = parseFloat(time) * (time.endsWith('ms') ? 1 : 1000);
    const easing = styles.getPropertyValue('--ease-entrance');
    const animations = Array.from(content.current.querySelectorAll('[data-enter]'), (element, i) =>
      element.animate([
        {opacity: 0, transform: 'translateY(var(--spacing-4))'},
        {opacity: 1, transform: 'none'},
      ], {duration, delay: i * duration / 8, easing, fill: 'backwards'}),
    );
    return () => animations.forEach(animation => animation.cancel());
  }, [motion]);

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
              endContent={!compact && <Icon icon="arrowUp" style={{rotate: '45deg'}} />} />
          }
        />
      }>
      <Center axis="horizontal">
        <VStack ref={content} width="100%" maxWidth={1200} paddingInline={6} paddingBlock={10} gap={10} hAlign="center">
          <VStack width="100%" hAlign="center" gap={8} paddingBlock={5}>
            <InteractiveLogo motion={motion} />
            <VStack gap={4} hAlign="center">
              <Heading data-enter="" level={1} type="display-1" textWrap="balance" justify="center"
                style={{letterSpacing: '-0.055em'}}>
                Fiecare ascultare{' '}
                <Text type="inherit" style={{
                  background: 'linear-gradient(110deg, var(--color-quorum-start), var(--color-quorum-end))',
                  backgroundClip: 'text',
                  color: 'transparent',
                }}>contează.</Text>
              </Heading>
              <VStack maxWidth={640} data-enter="">
                <Text as="p" size="lg" color="secondary" justify="center" textWrap="balance"
                  style={{fontSize: 'clamp(1rem, 1.45vw, 1.25rem)', lineHeight: 1.5}}>
                  Quorum ajută labelurile să pregătească rapoartele UPFR, iar artiștii
                  să își urmărească drepturile și să participe la decizii.
                </Text>
              </VStack>
            </VStack>
            <HStack data-enter="" gap={3} wrap="wrap" hAlign="center" width="100%">
              <Button label="Deschide studioul" variant="primary" size="lg" href={labelsPath} width={compact ? '100%' : undefined}
                endContent={<Icon icon="arrowUp" style={{rotate: '90deg'}} />} />
              <Button label="Spațiul artiștilor" size="lg" href={membersPath} width={compact ? '100%' : undefined} />
            </HStack>
          </VStack>
          <Grid columns={{minWidth: 340, max: 2, repeat: 'fit'}} gap={5} width="100%" maxWidth={1040}>
            {spaces.map(space => (
              <ClickableCard data-enter="" key={space.path} label={space.title} href={space.path} padding={6}>
                <VStack gap={4}>
                  <HStack vAlign="center" hAlign="between">
                    <VStack padding={3} style={{
                      color: space.color,
                      background: `color-mix(in srgb, ${space.color} 12%, transparent)`,
                      borderRadius: 'var(--radius-container)',
                    }}>
                      <Icon icon={space.icon} size="lg" />
                    </VStack>
                    <Icon icon="arrowUp" color="secondary" size="lg" style={{rotate: '45deg'}} />
                  </HStack>
                  <VStack gap={2}>
                    <Heading level={2} style={{letterSpacing: '-0.03em'}}>{space.title}</Heading>
                    <Text as="p" size="lg" color="secondary">{space.description}</Text>
                  </VStack>
                  <Text type="label" style={{color: space.color}}>{space.access}</Text>
                </VStack>
              </ClickableCard>
            ))}
          </Grid>
          <Text color="secondary" type="supporting" justify="center">
            Prototip · Nu trimite rapoarte sau voturi oficiale
          </Text>
        </VStack>
      </Center>
    </AppShell>
  );
}
