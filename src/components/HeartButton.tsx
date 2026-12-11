import { useCollection } from '../collection';

interface Props {
  slug: string;
  title: string;
  className?: string;
}

export function HeartButton({ slug, title, className = 'icon-btn' }: Props) {
  const { isWished, toggleWish } = useCollection();
  const wished = isWished(slug);

  return (
    <button
      type="button"
      className={className}
      aria-pressed={wished}
      aria-label={wished ? `Remove ${title} from wishlist` : `Add ${title} to wishlist`}
      title={wished ? 'Remove from wishlist' : 'Add to wishlist'}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        toggleWish(slug);
      }}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 20 20"
        fill={wished ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.6"
        aria-hidden="true"
      >
        <path d="M10 17s-6.5-4.2-6.5-8.3A3.7 3.7 0 0 1 10 6a3.7 3.7 0 0 1 6.5 2.7C16.5 12.8 10 17 10 17z" />
      </svg>
    </button>
  );
}
