import * as stylex from '@stylexjs/stylex';
import type { EditorialCTAButton } from '@bdkinc/content';
import CTAButton from '@/components/CTAButton';

const styles = stylex.create({
  row: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '1rem',
    justifyContent: 'center',
    paddingInline: '1rem',
    paddingBottom: '4rem',
  },
  button: {
    maxWidth: '100%',
    height: 'auto',
    whiteSpace: 'normal',
    overflowWrap: 'anywhere',
    textAlign: 'center',
  },
});

interface Props {
  buttons?: EditorialCTAButton[];
  inline?: boolean;
}

export default function AdditionalCTAButtons({ buttons, inline = false }: Props) {
  if (!buttons?.length) return null;
  const links = buttons.map(({ label, href, style, openInNewTab }, index) => (
    <CTAButton
      key={index}
      href={href}
      variant={style === 'secondary' ? 'outline' : 'default'}
      target={openInNewTab ? '_blank' : undefined}
      xstyle={styles.button}
    >
      {label}
    </CTAButton>
  ));
  return inline ? <>{links}</> : <div {...stylex.props(styles.row)}>{links}</div>;
}
