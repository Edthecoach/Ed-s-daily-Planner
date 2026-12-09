import React from 'react';
import {
  Home,
  Briefcase,
  Users,
  HeartHandshake,
  PenTool,
  BookOpen,
  Compass,
  Activity,
  FolderKanban,
  Sparkles,
  Target,
  Bookmark,
  Layers,
} from 'lucide-react';

interface AreaIconProps {
  name: string;
  className?: string;
  color?: string;
}

export const AreaIcon: React.FC<AreaIconProps> = ({ name, className = 'w-4 h-4' }) => {
  switch (name) {
    case 'Home':
      return <Home className={className} />;
    case 'Briefcase':
      return <Briefcase className={className} />;
    case 'Users':
      return <Users className={className} />;
    case 'HeartHandshake':
      return <HeartHandshake className={className} />;
    case 'PenTool':
      return <PenTool className={className} />;
    case 'BookOpen':
      return <BookOpen className={className} />;
    case 'Compass':
      return <Compass className={className} />;
    case 'Activity':
      return <Activity className={className} />;
    case 'FolderKanban':
      return <FolderKanban className={className} />;
    case 'Sparkles':
      return <Sparkles className={className} />;
    case 'Target':
      return <Target className={className} />;
    case 'Bookmark':
      return <Bookmark className={className} />;
    default:
      return <Layers className={className} />;
  }
};
