import React, { useEffect, useRef } from 'react';
import { StyleSheet, View, Animated } from 'react-native';
import { COLORS } from '../theme/colors';

export const BouncingDots: React.FC = () => {
  const dot1Y = useRef(new Animated.Value(0)).current;
  const dot2Y = useRef(new Animated.Value(0)).current;
  const dot3Y = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const bounce = (val: Animated.Value, delay: number) => {
      return Animated.sequence([
        Animated.delay(delay),
        Animated.loop(
          Animated.sequence([
            Animated.timing(val, {
              toValue: -8,
              duration: 300,
              useNativeDriver: true,
            }),
            Animated.timing(val, {
              toValue: 0,
              duration: 300,
              useNativeDriver: true,
            }),
            Animated.delay(400),
          ])
        ),
      ]);
    };

    const anim = Animated.parallel([
      bounce(dot1Y, 0),
      bounce(dot2Y, 150),
      bounce(dot3Y, 300),
    ]);

    anim.start();

    return () => {
      anim.stop();
    };
  }, []);

  return (
    <View style={styles.container}>
      <Animated.View
        style={[styles.dot, { transform: [{ translateY: dot1Y }] }]}
      />
      <Animated.View
        style={[styles.dot, { transform: [{ translateY: dot2Y }] }]}
      />
      <Animated.View
        style={[styles.dot, { transform: [{ translateY: dot3Y }] }]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 24,
    paddingHorizontal: 8,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.primaryLight,
    marginHorizontal: 3,
  },
});
