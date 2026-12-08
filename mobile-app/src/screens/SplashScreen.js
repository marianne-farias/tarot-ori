import { Image, Pressable, StyleSheet, View } from "react-native";
import TarotPattern from "../components/TarotPattern";
import { colors } from "../theme/colors";

const logo = require("../assets/logo-tarot-ori.png");

export default function SplashScreen({ onStart }) {
  return (
    <Pressable style={styles.screen} onPress={onStart}>
      <TarotPattern />
      <View style={styles.logoWrap}>
        <Image source={logo} style={styles.logo} resizeMode="contain" />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: colors.backgroundPrimaryLight,
    flex: 1,
    overflow: "hidden"
  },
  logoWrap: {
    alignItems: "center",
    left: "50%",
    marginLeft: -117.5,
    position: "absolute",
    top: 322,
    width: 235
  },
  logo: {
    height: 156,
    width: 235
  }
});
