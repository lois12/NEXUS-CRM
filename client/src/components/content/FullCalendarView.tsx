import { useMemo } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import listPlugin from '@fullcalendar/list';
import { ContentPost, SocialPlatform, ContentStatus } from '../../types';
import { getPostPlatforms, getPrimaryPlatform, matchesPostSearch, parseLocalDate, hasExplicitTime } from './contentHelpers';

const platformColors: Record<SocialPlatform, string> = {
  telegram: '#0088cc',
  vk: '#0077ff',
  site: '#10b981',
  max: '#f97316',
};

interface FullCalendarViewProps {
  posts: ContentPost[];
  filterPlatform: SocialPlatform | 'all';
  filterStatus?: ContentStatus | 'all';
  searchQuery?: string;
  canEdit?: boolean;
  onDateClick: (date: Date) => void;
  onEventClick: (post: ContentPost) => void;
  onEventDrop: (postId: string, newDate: Date, isTimedDrop?: boolean) => void;
}

export default function FullCalendarView({
  posts,
  filterPlatform,
  filterStatus = 'all',
  searchQuery = '',
  canEdit = true,
  onDateClick,
  onEventClick,
  onEventDrop,
}: FullCalendarViewProps) {
  const events = useMemo(() => {
    return posts
      .filter((p) => {
        if (filterPlatform !== 'all' && !getPostPlatforms(p).includes(filterPlatform)) return false;
        if (filterStatus !== 'all' && p.status !== filterStatus) return false;
        if (!matchesPostSearch(p, searchQuery)) return false;
        return Boolean(p.scheduledDate || p.createdAt);
      })
      .map((post) => {
        const dateStr = post.scheduledDate || post.createdAt;
        const parsedStart = dateStr ? parseLocalDate(dateStr) : undefined;
        const tags = getPostPlatforms(post);
        const primary = getPrimaryPlatform(post);
        const color = platformColors[primary] || '#6b7280';
        const platformLabel = tags.map((t) => (t === 'telegram' ? 'ТГ' : t.toUpperCase())).join('·');
        const isScheduled = Boolean(post.scheduledDate);
        const isTimed = Boolean(post.scheduledDate && hasExplicitTime(post.scheduledDate));

        return {
          id: post.id,
          title: `[${platformLabel}] ${post.title}`,
          start: parsedStart,
          allDay: isScheduled ? !isTimed : true,
          editable: isScheduled,
          backgroundColor: `${color}25`,
          borderColor: `${color}75`,
          textColor: color,
          extendedProps: {
            post,
            platformColor: color,
          },
        };
      });
  }, [posts, filterPlatform, filterStatus, searchQuery]);

  return (
    <div className="nexus-fullcalendar">
      <FullCalendar
        plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin, listPlugin]}
        initialView="dayGridMonth"
        locale="ru"
        firstDay={1}
        headerToolbar={{
          left: 'prev,next today',
          center: 'title',
          right: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek',
        }}
        buttonText={{
          today: 'СЕГОДНЯ',
          month: 'МЕСЯЦ',
          week: 'НЕДЕЛЯ',
          day: 'ДЕНЬ',
          list: 'СПИСОК',
        }}
        height="auto"
        dayMaxEvents={3}
        moreLinkText="+ ещё"
        events={events}
        dateClick={(arg: any) => onDateClick(new Date(arg.date))}
        eventClick={(arg: any) => {
          const post = arg.event.extendedProps?.post as ContentPost;
          if (post) onEventClick(post);
        }}
        editable={canEdit}
        eventDrop={(arg: any) => {
          const postId = arg.event.id;
          const newDate = arg.event.start;
          const isTimedDrop = String(arg.view?.type || '').startsWith('timeGrid');
          if (postId && newDate) onEventDrop(postId, newDate, isTimedDrop);
          else arg.revert();
        }}
        eventDisplay="block"
        displayEventEnd={false}
        nowIndicator={true}
        weekNumbers={false}
        navLinks={true}
        dayHeaderFormat={{ weekday: 'short' }}
        eventTimeFormat={{
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }}
        slotLabelFormat={{
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }}
      />
    </div>
  );
}
