import {Button} from '@astryxdesign/core/Button';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {Heading, Text} from '@astryxdesign/core/Text';
import type {ReactNode} from 'react';
import {privacyPath} from '../quorum/navigation';
import {memberPaths} from './navigation';

export function MemberPage({
  eyebrow,
  title,
  description,
  actions,
  backHref,
  backLabel = 'Înapoi',
  children,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  backHref?: string;
  backLabel?: string;
  children: ReactNode;
}) {
  return (
    <VStack gap={8} width="100%" maxWidth={900} hAlign="start">
      <VStack gap={3} width="100%" maxWidth={720} hAlign="start">
        {backHref && <Button label={backLabel} variant="secondary" size="sm" href={backHref} />}
        <Text type="label" color="accent">{eyebrow}</Text>
        <Heading level={1} type="display-2" textWrap="balance">{title}</Heading>
        {description && <Text as="p" color="secondary" size="lg">{description}</Text>}
        {actions && <HStack gap={2} wrap="wrap">{actions}</HStack>}
      </VStack>
      {children}
    </VStack>
  );
}

export function SectionHeading({title, description, action}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <HStack gap={4} wrap="wrap" vAlign="center" hAlign="between" width="100%">
      <VStack gap={1} hAlign="start" maxWidth={620}>
        <Heading level={2}>{title}</Heading>
        {description && <Text as="p" color="secondary">{description}</Text>}
      </VStack>
      {action}
    </HStack>
  );
}

export function MetaRow({items}: {items: Array<{label: string; value: string}>}) {
  return (
    <HStack gap={6} wrap="wrap">
      {items.map(item => (
        <VStack key={item.label} gap={0.5} hAlign="start">
          <Text type="label" color="secondary">{item.label}</Text>
          <Text weight="medium">{item.value}</Text>
        </VStack>
      ))}
    </HStack>
  );
}

// Shared across every member screen through the MembersApp shell.
export function MemberFooter() {
  return (
    <HStack gap={4} wrap="wrap" hAlign="between" vAlign="center" width="100%">
      <VStack gap={0.5} hAlign="start">
        <Text type="label" color="secondary">Prototip · date demonstrative</Text>
        <Text type="supporting" color="secondary">
          Quorum nu ține voturi, nu primește procuri și nu vinde date.
        </Text>
      </VStack>
      <HStack gap={4} wrap="wrap">
        <Link href={privacyPath}>Nota de confidențialitate</Link>
        <Link href={memberPaths.privacyEn}>Privacy notice (EN)</Link>
        <Link href={memberPaths.cookiePolicy}>Cookie-uri</Link>
        <Link href={memberPaths.join}>Datele mele</Link>
      </HStack>
    </HStack>
  );
}
