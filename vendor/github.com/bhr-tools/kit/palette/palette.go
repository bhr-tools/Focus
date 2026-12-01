// Package palette is the ordered list of colours given to things a user
// names (Focus's and Project's projects): the n-th created gets Colors[n %
// len]. Stored with the thing, so a colour never changes once given.
package palette

// Colors are Rosé Pine's, in the order Focus has always used.
var Colors = []string{
	"#eb6f92", // Love
	"#f6c177", // Gold
	"#ebbcba", // Rose
	"#31748f", // Pine
	"#9ccfd8", // Foam
	"#c4a7e7", // Iris
	"#ea9a97", // Accent Love 2
	"#56949f", // Accent Foam 2
	"#b4637a", // Accent Rose 2
	"#ea9d34", // Accent Gold 2
}

// Nth is the colour of the n-th thing created (from 0).
func Nth(n int) string {
	if n < 0 {
		n = -n
	}
	return Colors[n%len(Colors)]
}
