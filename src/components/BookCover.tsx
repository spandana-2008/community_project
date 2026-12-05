import { useState } from 'react';
import { BookOpen } from 'lucide-react';

interface BookCoverProps {
  coverUrl?: string;
  title: string;
  author?: string;
  className?: string;
}

export function BookCover({ coverUrl, title, author, className = 'w-14 h-20' }: BookCoverProps) {
  const [failed, setFailed] = useState(false);

  if (coverUrl && !failed) {
    return (
      <div
        className={`relative overflow-hidden rounded-lg border border-[#E3DDD0] bg-[#F1ECE1] shrink-0 ${className}`}
      >
        <img
          src={coverUrl}
          alt={`Cover of ${title}`}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden rounded-lg border border-[#D4CEC0] bg-gradient-to-br from-[#132238] via-[#1E3A5F] to-[#2B4C73] text-white p-2 flex flex-col justify-between shrink-0 ${className}`}
    >
      <BookOpen className="w-3.5 h-3.5 text-[#A7C4AE]" />
      <div>
        <p className="text-[10px] font-semibold leading-tight line-clamp-2 text-[#F8F5EE]">
          {title}
        </p>
        {author && (
          <p className="text-[8px] text-[#CBD5E1] truncate mt-0.5">{author}</p>
        )}
      </div>
    </div>
  );
}
