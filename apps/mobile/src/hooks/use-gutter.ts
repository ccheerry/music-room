import { useWindowDimensions } from 'react-native';

import { Gutter } from '@/constants/theme';

// Material medium width: from here pages get the wider margin.
const REGULAR_MIN_WIDTH = 600;

export const useGutter = () =>
	useWindowDimensions().width >= REGULAR_MIN_WIDTH ? Gutter.regular : Gutter.compact;
