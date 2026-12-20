// Toy behavioral views for test only; not a PDK.
module MUX2_X1(input A,B,S,output Y);
  assign Y = S ? B : A;
endmodule
module DFF_X1(input D,CK,output reg Q);
  always @(posedge CK) Q <= D;
endmodule
