import { StyleSheet, View } from "react-native";
import { colors } from "../theme/colors";

const marks = [
  [12, 98, 4], [52, 72, 2], [304, 54, 3], [340, 188, 2],
  [26, 314, 3], [332, 388, 4], [74, 616, 2], [294, 692, 3],
  [188, 42, 2], [178, 724, 2], [18, 704, 3], [350, 640, 2],
  [96, 218, 2], [278, 256, 3], [128, 586, 3], [232, 548, 2]
];

export default function TarotPattern() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={styles.outerRing} />
      <View style={styles.innerRing} />
      <View style={styles.verticalLine} />
      {marks.map(([left, top, size], index) => (
        <View
          key={`${left}-${top}-${index}`}
          style={[styles.mark, { left, top, height: size, width: size }]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  outerRing: {
    borderColor: colors.brandPrimaryShadowLight,
    borderRadius: 356,
    borderWidth: 1,
    height: 712,
    left: -168,
    opacity: 0.32,
    position: "absolute",
    top: 44,
    width: 712
  },
  innerRing: {
    borderColor: colors.brandPrimaryShadowLight,
    borderRadius: 290,
    borderWidth: 1,
    height: 580,
    left: -102,
    opacity: 0.26,
    position: "absolute",
    top: 110,
    width: 580
  },
  verticalLine: {
    backgroundColor: colors.brandPrimaryLight,
    height: 578,
    left: 187,
    opacity: 0.25,
    position: "absolute",
    top: 111,
    width: 1
  },
  mark: {
    backgroundColor: "#A08757",
    borderRadius: 4,
    opacity: 0.8,
    position: "absolute"
  }
});
