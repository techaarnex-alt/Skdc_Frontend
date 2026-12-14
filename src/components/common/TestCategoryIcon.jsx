import React from 'react';
import {
  LuActivity,
  LuBug,
  LuCircleDot,
  LuClipboardPlus,
  LuDroplet,
  LuEllipsis,
  LuFlaskConical,
  LuLayers,
  LuLayoutGrid,
  LuMicroscope,
  LuShieldPlus,
} from 'react-icons/lu';

const categoryIcons = {
  "all": LuLayoutGrid,
  "haematology": LuDroplet,
  "biochemistry": LuFlaskConical,
  "serology & immunology": LuShieldPlus,
  "clinical pathology": LuClipboardPlus,
  "cytology": LuCircleDot,
  "microbiology": LuBug,
  "endocrinology": LuActivity,
  "histopathology": LuMicroscope,
  "others": LuEllipsis,
  "miscellaneous": LuLayers,
};

export default function TestCategoryIcon({ category, className }) {
  const Icon = categoryIcons[category.trim().toLowerCase()] || LuLayers;
  return <Icon className={className} size={16} aria-hidden="true" />;
}
